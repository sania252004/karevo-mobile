# KAREVO Garage Mobile App (Expo SDK 52)

Dedicated garage-only workshop application (React Native / Expo SDK 52) for **Owners**, **Managers**, and **Mechanics**, connected to the Autospire Spring Boot API through a zero-dependency Node.js auth proxy (`auth-proxy/server.mjs`).

No hardcoded IP addresses or client secrets live in the app:
- **On LAN:** the app automatically detects your PC's Wi-Fi IP from Expo and connects to port `8090`.
- **On Web:** automatically uses the current browser hostname on port `8090`.
- **Remote testers (different Wi-Fi / mobile data):** set `EXPO_PUBLIC_API_URL` in a root `.env` file to a public HTTPS proxy URL (tunnel or deployed server).

## 1. Prerequisites
- Node.js 18+
- Running **Autospire Backend API** (`http://localhost:8080`, via Docker Compose or Maven)
- Expo Go (**SDK 52**) on Android/iOS, or a web browser

## 2. Configure the Auth Proxy
```powershell
cd auth-proxy
copy .env.example .env
```
Edit `auth-proxy/.env`:
```env
PROXY_PORT=8090
BACKEND_URL=http://localhost:8080
PORTAL_CLIENT_ID=autospire-portal-server
PORTAL_CLIENT_SECRET=<your-portal-client-secret>
OWNER_OTP_ENABLED=true
OWNER_OTP_FIXED_CODE=1234
```
*(Never commit `auth-proxy/.env`. Clear `OWNER_OTP_FIXED_CODE` to generate random 4-digit codes logged to the proxy console.)*

## 3. Install & Run Locally (3 Terminals)

**Terminal 1 — Backend API (`8080`)**
```powershell
cd <path-to-autospire>
docker compose up -d backend
```

**Terminal 2 — Garage Auth Proxy (`8090`)**
```powershell
cd karevo-mobile
node auth-proxy/server.mjs
```

**Terminal 3 — Expo App (`8081`)**
```powershell
cd karevo-mobile
npm install
npx expo start
```
- **Same Wi-Fi (Phone):** scan the QR code in Expo Go — the app auto-detects your PC's IP on port `8090`.
- **Browser:** press **`w`** (uses `localhost:8090` automatically).
- **Android Emulator:** press **`a`** (falls back to `10.0.2.2:8090`).

> **Windows tip if `--tunnel` fails on missing `adb.exe`:**
> ```powershell
> $env:ANDROID_HOME='C:\__skip_adb__'
> npx expo start --tunnel
> ```

## 4. Sharing With Testers on Different Wi-Fi / Mobile Data
Expo's `--tunnel` only exposes port `8081` (UI), not port `8090` (API). To let external testers sign in:
1. Expose port `8090` with a public HTTPS URL (e.g., `ngrok http 8090`, `cloudflared tunnel --url http://localhost:8090`, or deploy `auth-proxy/server.mjs` to Render/Railway/Fly.io).
2. Create a root `.env` file (copy `.env.example`) and set:
   ```env
   EXPO_PUBLIC_API_URL=https://<your-public-proxy-url>
   ```
3. Restart Expo with `npx expo start --tunnel --clear`.

## 5. Role Hierarchy & Tabs
| Account | Owner Tab | Manager Tab | Mechanic Tab |
|---|---|---|---|
| **Owner** (`GARAGE_OWNER`) | Allowed (OTP) | Allowed (no OTP) | Allowed (no OTP) |
| **Manager** (`GARAGE_MANAGER`) | `Login prohibited` | Allowed (OTP) | Allowed (no OTP) |
| **Mechanic** (`MECHANIC`) | `Login prohibited` | `Login prohibited` | Allowed (no OTP) |

- **Owner:** `My Garage`, `Bookings`, `Requests`, `Team` (Managers & Mechanics), `Hours`
- **Manager:** `My Garage`, `Bookings`, `Requests`, `Team` (Mechanics only; Owners hidden), `Hours`
- **Mechanic:** `My Garage` (My Tasks Summary), `Bookings / My Tasks` (assigned only), `Hours` (read-only)

See `docs/KAREVO-Garage-Mobile-Documentation.docx` for the full API reference and architecture guide.
