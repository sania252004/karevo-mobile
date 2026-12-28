import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load optional auth-proxy/.env without extra dependencies.
const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
}

const PORT = Number(process.env.PROXY_PORT || 8090);
const BACKEND_URL = (process.env.BACKEND_URL || "http://localhost:8080").replace(/\/+$/, "");
const PORTAL_CLIENT_ID = process.env.PORTAL_CLIENT_ID || "autospire-portal-server";
const PORTAL_CLIENT_SECRET = process.env.PORTAL_CLIENT_SECRET || "";
const OWNER_OTP_ENABLED = String(process.env.OWNER_OTP_ENABLED ?? "true").toLowerCase() !== "false";
const OWNER_OTP_FIXED_CODE = (process.env.OWNER_OTP_FIXED_CODE || "").trim();

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_KEY_FILE = path.join(__dirname, ".session-key");
const SESSIONS_FILE = path.join(__dirname, ".sessions.json");

function loadSessionKey() {
  try {
    if (fs.existsSync(SESSION_KEY_FILE)) {
      const buf = Buffer.from(fs.readFileSync(SESSION_KEY_FILE, "utf8").trim(), "base64");
      if (buf.length === 32) return buf;
    }
  } catch {
    // Regenerate below if unreadable.
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(SESSION_KEY_FILE, key.toString("base64"), { mode: 0o600 });
  return key;
}

const SESSION_KEY = loadSessionKey();

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function loadSessionsMap() {
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SESSIONS_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveSessionsMap(map) {
  const tmp = `${SESSIONS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(map), { mode: 0o600 });
  fs.renameSync(tmp, SESSIONS_FILE);
}

function encryptPayload(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", SESSION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(obj), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  };
}

function decryptPayload(entry) {
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    SESSION_KEY,
    Buffer.from(entry.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(entry.tag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(entry.data, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8"));
}

function issueRefreshToken(loginEmail, password, expectedRole) {
  const refreshToken = crypto.randomBytes(32).toString("base64url");
  const key = hashToken(refreshToken);
  const expiresAt = Date.now() + REFRESH_TTL_MS;
  const map = loadSessionsMap();
  map[key] = { ...encryptPayload({ loginEmail, password, expectedRole }), expiresAt };
  saveSessionsMap(map);
  return refreshToken;
}

function readRefreshRecord(refreshToken) {
  if (!refreshToken || typeof refreshToken !== "string") return null;
  const key = hashToken(refreshToken);
  const map = loadSessionsMap();
  const entry = map[key];
  if (!entry) return null;
  if (!entry.expiresAt || entry.expiresAt <= Date.now()) {
    delete map[key];
    saveSessionsMap(map);
    return null;
  }
  try {
    const payload = decryptPayload(entry);
    return { key, ...payload };
  } catch {
    delete map[key];
    saveSessionsMap(map);
    return null;
  }
}

function touchRefreshRecord(key) {
  const map = loadSessionsMap();
  if (!map[key]) return;
  map[key].expiresAt = Date.now() + REFRESH_TTL_MS;
  saveSessionsMap(map);
}

function revokeRefreshToken(refreshToken) {
  if (!refreshToken || typeof refreshToken !== "string") return;
  const key = hashToken(refreshToken);
  const map = loadSessionsMap();
  if (key in map) {
    delete map[key];
    saveSessionsMap(map);
  }
}

/** Held Owner login tokens awaiting OTP verification. Never exposed before verification. */
const pendingOtpChallenges = new Map();

// Clean up expired challenges and persistent sessions periodically.
setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of pendingOtpChallenges.entries()) {
    if (entry.expiresAt <= now) {
      pendingOtpChallenges.delete(id);
      void revokeBackendToken(entry.accessToken);
    }
  }
  const map = loadSessionsMap();
  let dirty = false;
  for (const [k, entry] of Object.entries(map)) {
    if (!entry?.expiresAt || entry.expiresAt <= now) {
      delete map[k];
      dirty = true;
    }
  }
  if (dirty) saveSessionsMap(map);
}, 60 * 1000).unref();

// Strictly Garage Hub + public catalog/onboarding routes.
const ALLOWED_PREFIXES = [
  "/api/v1/garage/",
  "/api/v1/garages/",
  "/api/v1/providers/",
  "/api/v1/staff/me",
  "/api/v1/promotion-templates",
  "/api/v1/branding",
  "/api/v1/emirates",
  "/api/v1/service-categories",
  "/api/v1/garage-enquiries",
  "/api/v1/media/",
  "/api/v1/home",
];

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        req.destroy();
        reject(new Error("Payload too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw.length) return {};
  return JSON.parse(raw.toString("utf8"));
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
}

function generateOtpCode() {
  if (/^\d{4,6}$/.test(OWNER_OTP_FIXED_CODE)) return OWNER_OTP_FIXED_CODE;
  return String(crypto.randomInt(1000, 10000));
}

function maskEmail(email) {
  const [user, domain] = String(email || "").split("@");
  if (!domain) return "***";
  const prefix = user.length <= 1 ? "*" : `${user[0]}***`;
  return `${prefix}@${domain}`;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function phoneToTechEmail(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("0")) digits = `971${digits.slice(1)}`;
  else if (digits.length === 9 && digits.startsWith("5")) digits = `971${digits}`;
  return digits ? `tech.${digits}@karevo.tech` : "";
}

async function revokeBackendToken(token) {
  if (!token) return;
  try {
    await fetch(`${BACKEND_URL}/api/v1/staff/auth/logout`, {
      method: "POST",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    });
  } catch {
    // Best-effort cleanup.
  }
}

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = parsedUrl.pathname;

  try {
    // Strictly GARAGE portal login; holds Owner tokens behind 2FA OTP when enabled.
    if (
      (pathname === "/api/mobile/garage/auth/login" || pathname === "/api/mobile/staff/auth/login") &&
      req.method === "POST"
    ) {
      if (!PORTAL_CLIENT_SECRET) {
        sendJson(res, 500, { detail: "PORTAL_CLIENT_SECRET is missing in auth-proxy/.env" });
        return;
      }
      let input = {};
      try {
        input = await readJson(req);
      } catch {
        sendJson(res, 400, { detail: "Invalid JSON body" });
        return;
      }
      const rawIdentifier =
        typeof input.phone === "string" && input.phone.trim()
          ? input.phone.trim()
          : typeof input.email === "string"
            ? input.email.trim()
            : "";
      const loginEmail =
        rawIdentifier && !rawIdentifier.includes("@") ? phoneToTechEmail(rawIdentifier) : rawIdentifier;
      const payload = JSON.stringify({
        portal: "GARAGE",
        email: loginEmail,
        password: typeof input.password === "string" ? input.password : "",
      });
      const upstream = await fetch(`${BACKEND_URL}/api/v1/staff/auth/token`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from(`${PORTAL_CLIENT_ID}:${PORTAL_CLIENT_SECRET}`).toString("base64")}`,
        },
        body: payload,
      });

      const contentType = upstream.headers.get("content-type");
      const rawText = await upstream.text();

      if (!upstream.ok) {
        if (contentType) res.setHeader("Content-Type", contentType);
        res.writeHead(upstream.status);
        res.end(rawText);
        return;
      }

      const tokenData = JSON.parse(rawText);
      const meRes = await fetch(`${BACKEND_URL}/api/v1/staff/me`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${tokenData.accessToken}` },
      });
      if (!meRes.ok) {
        await revokeBackendToken(tokenData.accessToken);
        sendJson(res, 502, { detail: "Could not verify account role." });
        return;
      }
      const me = await meRes.json();
      const mustChangePassword = Boolean(tokenData.mustChangePassword || me.mustChangePassword);
      const roles = Array.isArray(me.roles) ? me.roles : [];
      const actualRole = roles.includes("GARAGE_OWNER")
        ? "GARAGE_OWNER"
        : roles.includes("GARAGE_MANAGER")
          ? "GARAGE_MANAGER"
          : roles.includes("MECHANIC")
            ? "MECHANIC"
            : null;

      // Backend issues tokens with empty roles when mustChangePassword=true;
      // those tokens already passed GARAGE portal auth and can only change the password.
      if (!actualRole && mustChangePassword) {
        sendJson(res, 200, {
          otpRequired: false,
          accessToken: tokenData.accessToken,
          expiresIn: tokenData.expiresIn,
          mustChangePassword: true,
          user: { ...me, mustChangePassword: true },
        });
        return;
      }

      if (!actualRole) {
        await revokeBackendToken(tokenData.accessToken);
        sendJson(res, 403, { detail: "Login prohibited" });
        return;
      }

      // Enforce hierarchy without leaking account role:
      // Owner -> Owner/Manager/Mechanic | Manager -> Manager/Mechanic | Mechanic -> Mechanic only.
      const ROLE_RANK = { GARAGE_OWNER: 3, GARAGE_MANAGER: 2, MECHANIC: 1 };
      const selectedRole = typeof input.expectedRole === "string" ? input.expectedRole.trim() : "";
      if (selectedRole && ROLE_RANK[selectedRole] && ROLE_RANK[selectedRole] > ROLE_RANK[actualRole]) {
        await revokeBackendToken(tokenData.accessToken);
        sendJson(res, 403, { detail: "Login prohibited" });
        return;
      }

      // OTP is required ONLY when signing into the matching Owner or Manager tab.
      // Downward logins (Owner -> Manager/Mechanic, Manager -> Mechanic) and Mechanic logins skip OTP.
      const effectiveRole = selectedRole || actualRole;
      const requiresOtp =
        OWNER_OTP_ENABLED &&
        ((actualRole === "GARAGE_OWNER" && effectiveRole === "GARAGE_OWNER") ||
          (actualRole === "GARAGE_MANAGER" && effectiveRole === "GARAGE_MANAGER"));

      if (requiresOtp) {
        const challengeId = crypto.randomUUID();
        const code = generateOtpCode();
        const destination = maskEmail(me.email);
        const now = Date.now();
        pendingOtpChallenges.set(challengeId, {
          accessToken: tokenData.accessToken,
          expiresIn: tokenData.expiresIn,
          mustChangePassword: Boolean(tokenData.mustChangePassword),
          user: me,
          expectedRole: actualRole,
          loginEmail,
          loginPassword: typeof input.password === "string" ? input.password : "",
          destination,
          code,
          attempts: 0,
          expiresAt: now + OTP_TTL_MS,
          lastSentAt: now,
        });
        console.log(`[OTP] Verification code for ${actualRole} ${destination}: ${code} (expires in 5m)`);
        sendJson(res, 200, {
          otpRequired: true,
          challengeId,
          destination,
          expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
          resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
        });
        return;
      }

      const refreshToken = !mustChangePassword
        ? issueRefreshToken(loginEmail, typeof input.password === "string" ? input.password : "", effectiveRole)
        : undefined;
      sendJson(res, 200, {
        otpRequired: false,
        accessToken: tokenData.accessToken,
        expiresIn: tokenData.expiresIn,
        ...(refreshToken ? { refreshToken } : {}),
        mustChangePassword: Boolean(tokenData.mustChangePassword),
        user: me,
      });
      return;
    }

    if (pathname === "/api/mobile/garage/auth/otp/verify" && req.method === "POST") {
      let input = {};
      try {
        input = await readJson(req);
      } catch {
        sendJson(res, 400, { detail: "Invalid JSON body" });
        return;
      }
      const challengeId = typeof input.challengeId === "string" ? input.challengeId : "";
      const code = typeof input.code === "string" ? input.code.replace(/\D/g, "") : "";
      const entry = pendingOtpChallenges.get(challengeId);

      if (!entry || entry.expiresAt <= Date.now()) {
        if (entry) {
          pendingOtpChallenges.delete(challengeId);
          await revokeBackendToken(entry.accessToken);
        }
        sendJson(res, 401, { detail: "Verification code expired. Please sign in again." });
        return;
      }

      if (!code || !safeEqual(code, entry.code)) {
        entry.attempts += 1;
        if (entry.attempts >= OTP_MAX_ATTEMPTS) {
          pendingOtpChallenges.delete(challengeId);
          await revokeBackendToken(entry.accessToken);
          sendJson(res, 401, { detail: "Too many wrong attempts. Please sign in again." });
          return;
        }
        const left = OTP_MAX_ATTEMPTS - entry.attempts;
        sendJson(res, 401, { detail: `Invalid verification code. ${left} attempt(s) remaining.` });
        return;
      }

      pendingOtpChallenges.delete(challengeId);
      const refreshToken =
        !entry.mustChangePassword && entry.loginEmail && entry.loginPassword
          ? issueRefreshToken(entry.loginEmail, entry.loginPassword, entry.expectedRole)
          : undefined;
      sendJson(res, 200, {
        accessToken: entry.accessToken,
        expiresIn: entry.expiresIn,
        ...(refreshToken ? { refreshToken } : {}),
        mustChangePassword: entry.mustChangePassword,
        user: entry.user,
      });
      return;
    }

    if (pathname === "/api/mobile/garage/auth/otp/resend" && req.method === "POST") {
      let input = {};
      try {
        input = await readJson(req);
      } catch {
        sendJson(res, 400, { detail: "Invalid JSON body" });
        return;
      }
      const challengeId = typeof input.challengeId === "string" ? input.challengeId : "";
      const entry = pendingOtpChallenges.get(challengeId);

      if (!entry || entry.expiresAt <= Date.now()) {
        if (entry) {
          pendingOtpChallenges.delete(challengeId);
          await revokeBackendToken(entry.accessToken);
        }
        sendJson(res, 401, { detail: "Session expired. Please sign in again." });
        return;
      }

      const waitMs = OTP_RESEND_COOLDOWN_MS - (Date.now() - entry.lastSentAt);
      if (waitMs > 0) {
        sendJson(res, 429, {
          detail: `Please wait ${Math.ceil(waitMs / 1000)}s before requesting another code.`,
        });
        return;
      }

      entry.code = generateOtpCode();
      entry.lastSentAt = Date.now();
      entry.expiresAt = entry.lastSentAt + OTP_TTL_MS;
      console.log(`[OTP] Resent verification code for ${entry.destination}: ${entry.code}`);
      sendJson(res, 200, {
        sent: true,
        destination: entry.destination,
        resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
      });
      return;
    }

    if (pathname === "/api/mobile/garage/auth/otp/cancel" && req.method === "POST") {
      let input = {};
      try {
        input = await readJson(req);
      } catch {
        sendJson(res, 400, { detail: "Invalid JSON body" });
        return;
      }
      const challengeId = typeof input.challengeId === "string" ? input.challengeId : "";
      const entry = pendingOtpChallenges.get(challengeId);
      if (entry) {
        pendingOtpChallenges.delete(challengeId);
        await revokeBackendToken(entry.accessToken);
      }
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === "/api/mobile/garage/auth/refresh" && req.method === "POST") {
      if (!PORTAL_CLIENT_SECRET) {
        sendJson(res, 500, { detail: "PORTAL_CLIENT_SECRET is missing in auth-proxy/.env" });
        return;
      }
      let input = {};
      try {
        input = await readJson(req);
      } catch {
        sendJson(res, 400, { detail: "Invalid JSON body" });
        return;
      }
      const refreshToken = typeof input.refreshToken === "string" ? input.refreshToken.trim() : "";
      const record = readRefreshRecord(refreshToken);
      if (!record?.loginEmail || !record?.password) {
        sendJson(res, 401, { detail: "Session expired. Please sign in again." });
        return;
      }
      const upstream = await fetch(`${BACKEND_URL}/api/v1/staff/auth/token`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from(`${PORTAL_CLIENT_ID}:${PORTAL_CLIENT_SECRET}`).toString("base64")}`,
        },
        body: JSON.stringify({
          portal: "GARAGE",
          email: record.loginEmail,
          password: record.password,
        }),
      });
      if (!upstream.ok) {
        revokeRefreshToken(refreshToken);
        sendJson(res, 401, { detail: "Session expired. Please sign in again." });
        return;
      }
      const tokenData = await upstream.json();
      const meRes = await fetch(`${BACKEND_URL}/api/v1/staff/me`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${tokenData.accessToken}` },
      });
      if (!meRes.ok) {
        await revokeBackendToken(tokenData.accessToken);
        sendJson(res, 502, { detail: "Could not refresh account session." });
        return;
      }
      const me = await meRes.json();
      if (tokenData.mustChangePassword || me.mustChangePassword) {
        revokeRefreshToken(refreshToken);
        await revokeBackendToken(tokenData.accessToken);
        sendJson(res, 401, { detail: "Password reset required. Please sign in again." });
        return;
      }
      const roles = Array.isArray(me.roles) ? me.roles : [];
      const actualRole = roles.includes("GARAGE_OWNER")
        ? "GARAGE_OWNER"
        : roles.includes("GARAGE_MANAGER")
          ? "GARAGE_MANAGER"
          : roles.includes("MECHANIC")
            ? "MECHANIC"
            : null;
      if (!actualRole) {
        revokeRefreshToken(refreshToken);
        await revokeBackendToken(tokenData.accessToken);
        sendJson(res, 401, { detail: "Session expired. Please sign in again." });
        return;
      }
      touchRefreshRecord(record.key);
      sendJson(res, 200, {
        accessToken: tokenData.accessToken,
        expiresIn: tokenData.expiresIn,
        refreshToken,
        mustChangePassword: false,
        user: me,
      });
      return;
    }

    if (
      (pathname === "/api/mobile/garage/auth/logout" || pathname === "/api/mobile/staff/auth/logout") &&
      req.method === "POST"
    ) {
      try {
        const body = await readJson(req);
        if (typeof body?.refreshToken === "string" && body.refreshToken.trim()) {
          revokeRefreshToken(body.refreshToken.trim());
        }
      } catch {
        // Ignore empty/non-JSON body on logout.
      }
      const headers = { Accept: "application/json" };
      if (req.headers.authorization) headers.Authorization = req.headers.authorization;
      const upstream = await fetch(`${BACKEND_URL}/api/v1/staff/auth/logout`, {
        method: "POST",
        headers,
      });
      res.writeHead(upstream.status);
      res.end(Buffer.from(await upstream.arrayBuffer()));
      return;
    }

    if (!ALLOWED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      sendJson(res, 404, { detail: "Not found" });
      return;
    }

    const body = ["GET", "HEAD"].includes(req.method || "GET") ? undefined : await readBody(req);
    const headers = { Accept: req.headers.accept || "application/json" };
    if (req.headers["content-type"]) headers["Content-Type"] = req.headers["content-type"];
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;

    const upstream = await fetch(`${BACKEND_URL}${pathname}${parsedUrl.search}`, {
      method: req.method || "GET",
      headers,
      body,
    });

    const contentType = upstream.headers.get("content-type");
    if (contentType) res.setHeader("Content-Type", contentType);
    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter) res.setHeader("Retry-After", retryAfter);

    res.writeHead(upstream.status);
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    sendJson(res, 502, { detail: `Proxy error: ${err instanceof Error ? err.message : String(err)}` });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`KAREVO Garage auth proxy listening on http://0.0.0.0:${PORT}`);
  console.log(
    `Forwarding to BACKEND_URL=${BACKEND_URL} | secret=${Boolean(PORTAL_CLIENT_SECRET)} | ownerOtp=${OWNER_OTP_ENABLED}`,
  );
});
