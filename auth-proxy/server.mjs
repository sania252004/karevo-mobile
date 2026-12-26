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

/** Held Owner login tokens awaiting OTP verification. Never exposed before verification. */
const pendingOtpChallenges = new Map();

// Clean up expired challenges periodically.
setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of pendingOtpChallenges.entries()) {
    if (entry.expiresAt <= now) {
      pendingOtpChallenges.delete(id);
      void revokeBackendToken(entry.accessToken);
    }
  }
}, 60 * 1000).unref();

// Strictly Garage Hub + public catalog/onboarding routes.
const ALLOWED_PREFIXES = [
  "/api/v1/garage/",
  "/api/v1/garages/",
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
      const payload = JSON.stringify({
        portal: "GARAGE",
        email: typeof input.email === "string" ? input.email.trim() : "",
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
      const roles = Array.isArray(me.roles) ? me.roles : [];
      const actualRole = roles.includes("GARAGE_OWNER")
        ? "GARAGE_OWNER"
        : roles.includes("GARAGE_MANAGER")
          ? "GARAGE_MANAGER"
          : roles.includes("MECHANIC")
            ? "MECHANIC"
            : null;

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

      sendJson(res, 200, {
        otpRequired: false,
        accessToken: tokenData.accessToken,
        expiresIn: tokenData.expiresIn,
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
      sendJson(res, 200, {
        accessToken: entry.accessToken,
        expiresIn: entry.expiresIn,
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

    if (
      (pathname === "/api/mobile/garage/auth/logout" || pathname === "/api/mobile/staff/auth/logout") &&
      req.method === "POST"
    ) {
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
