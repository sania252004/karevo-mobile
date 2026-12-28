import Constants from "expo-constants";
import { NativeModules, Platform } from "react-native";

import type {
  AdditionalWorkInput,
  BookingStatus,
  ChatMessage,
  DayHours,
  Emirate,
  GarageBooking,
  GarageEnquiryRequest,
  GarageLoginResponse,
  GarageProfile,
  GarageRequest,
  HoursResponse,
  InvoiceResponse,
  QuoteSubmission,
  ServiceCategory,
  SitePage,
  SlaSummary,
  StaffProfile,
  StaffTokenResponse,
  TeamMember,
  TeamMemberInput,
  TeamWithPassword,
} from "../types/api";

const PROXY_PORT = "8090";

function isTunnelHost(host: string): boolean {
  return host.endsWith(".exp.direct") || host.endsWith(".expo.dev");
}

function extractHost(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.replace(/^https?:\/\//i, "").replace(/^exp:\/\//i, "").split("/")[0];
  const host = cleaned.split(":")[0]?.trim();
  if (!host || isTunnelHost(host)) return null;
  return host;
}

/**
 * Resolves the auth-proxy base URL automatically for any developer/network:
 * 1. Explicit EXPO_PUBLIC_API_URL (for deployed proxy or public tunnel URLs).
 * 2. On web, uses the current browser hostname on port 8090.
 * 3. On native (Expo Go / LAN), uses the Metro host IP on port 8090 automatically.
 * 4. Fallback for emulators/simulators.
 */
function resolveDefaultApiBase(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, "");

  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.hostname) {
    const protocol = window.location.protocol === "https:" ? "https:" : "http:";
    return `${protocol}//${window.location.hostname}:${PROXY_PORT}`;
  }

  const manifestHost =
    extractHost(Constants.expoConfig?.hostUri) ??
    extractHost((Constants as { manifest2?: { extra?: { expoClient?: { hostUri?: string } } } }).manifest2?.extra?.expoClient?.hostUri) ??
    extractHost(NativeModules.SourceCode?.scriptURL);

  if (manifestHost) {
    return `http://${manifestHost}:${PROXY_PORT}`;
  }

  return Platform.OS === "android" ? `http://10.0.2.2:${PROXY_PORT}` : `http://localhost:${PROXY_PORT}`;
}

export const DEFAULT_API_BASE = resolveDefaultApiBase();

export function normalizeBaseUrl(raw: string): string {
  return (raw || DEFAULT_API_BASE).trim().replace(/\/+$/, "");
}

/** Rewrites backend/localhost media URLs to point at the app's configured proxy host. */
export function resolveMediaUrl(url: string | null | undefined, baseUrl: string): string {
  if (!url || typeof url !== "string") return "";
  const match = /\/api\/v1\/media\/[^?#]+/.exec(url);
  if (match) return `${normalizeBaseUrl(baseUrl)}${match[0]}`;
  if (url.startsWith("/")) return `${normalizeBaseUrl(baseUrl)}${url}`;
  return url;
}

export type ApiError = Error & {
  status?: number;
  errors?: Record<string, string>;
  retryAfter?: string | null;
};

async function requestJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
  token?: string | null,
): Promise<T> {
  const url = `${normalizeBaseUrl(baseUrl)}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let payload: { detail?: string; message?: string; errors?: Record<string, string> } = {};
    try {
      payload = await res.json();
    } catch {
      // Non-JSON error response
    }
    const err = new Error(
      payload.detail || payload.message || `Request failed (${res.status})`,
    ) as ApiError;
    err.status = res.status;
    err.errors = payload.errors;
    err.retryAfter = res.headers.get("retry-after");
    throw err;
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  const json = JSON.parse(text);
  return (json && typeof json === "object" && "data" in json ? json.data : json) as T;
}

export const api = {
  // Public catalog / onboarding
  getHome: (baseUrl: string) => requestJson<SitePage>(baseUrl, "/api/v1/home"),
  getServices: (baseUrl: string) => requestJson<ServiceCategory[]>(baseUrl, "/api/v1/service-categories"),
  getEmirates: (baseUrl: string) => requestJson<Emirate[]>(baseUrl, "/api/v1/emirates"),
  submitGarageEnquiry: (baseUrl: string, body: GarageEnquiryRequest) =>
    requestJson<unknown>(baseUrl, "/api/v1/garage-enquiries", { method: "POST", body: JSON.stringify(body) }),

  // Garage staff authentication (via auth-proxy, strictly GARAGE portal)
  garageLogin: (baseUrl: string, email: string, password: string, expectedRole?: string) =>
    requestJson<GarageLoginResponse>(baseUrl, "/api/mobile/garage/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, expectedRole }),
    }),
  verifyOwnerOtp: (baseUrl: string, challengeId: string, code: string) =>
    requestJson<StaffTokenResponse>(baseUrl, "/api/mobile/garage/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ challengeId, code }),
    }),
  resendOwnerOtp: (baseUrl: string, challengeId: string) =>
    requestJson<{ sent: boolean; destination: string; resendCooldownSeconds: number }>(
      baseUrl,
      "/api/mobile/garage/auth/otp/resend",
      { method: "POST", body: JSON.stringify({ challengeId }) },
    ),
  cancelOwnerOtp: (baseUrl: string, challengeId: string) =>
    requestJson<void>(baseUrl, "/api/mobile/garage/auth/otp/cancel", {
      method: "POST",
      body: JSON.stringify({ challengeId }),
    }),
  refreshGarageSession: (baseUrl: string, refreshToken: string) =>
    requestJson<StaffTokenResponse>(baseUrl, "/api/mobile/garage/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    }),
  garageLogout: (baseUrl: string, token: string, refreshToken?: string | null) =>
    requestJson<void>(
      baseUrl,
      "/api/mobile/garage/auth/logout",
      {
        method: "POST",
        body: refreshToken ? JSON.stringify({ refreshToken }) : undefined,
      },
      token,
    ),
  getStaffMe: (baseUrl: string, token: string) =>
    requestJson<StaffProfile>(baseUrl, "/api/v1/staff/me", undefined, token),
  changePassword: (baseUrl: string, token: string, currentPassword: string, newPassword: string) =>
    requestJson<void>(
      baseUrl,
      "/api/v1/staff/me/password",
      { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) },
      token,
    ),

  // Garage Hub
  getMyGarage: (baseUrl: string, token: string) =>
    requestJson<GarageProfile>(baseUrl, "/api/v1/garage/me", undefined, token),
  getHours: (baseUrl: string, token: string) =>
    requestJson<HoursResponse>(baseUrl, "/api/v1/garage/hours", undefined, token),
  saveHours: (baseUrl: string, token: string, days: DayHours[]) =>
    requestJson<HoursResponse>(
      baseUrl,
      "/api/v1/garage/hours",
      { method: "PUT", body: JSON.stringify({ days }) },
      token,
    ),
  getSlaSummary: (baseUrl: string, token: string) =>
    requestJson<SlaSummary>(baseUrl, "/api/v1/garage/sla/summary", undefined, token),
  getTimeSlots: (baseUrl: string, garageId: string) =>
    requestJson<{ firstAvailable?: string | null }>(
      baseUrl,
      `/api/v1/providers/${encodeURIComponent(garageId)}/time-slots?days=7`,
    ),

  // Quote requests (owner/manager only)
  getRequests: (baseUrl: string, token: string) =>
    requestJson<GarageRequest[]>(baseUrl, "/api/v1/garage/requests", undefined, token),
  sendQuote: (baseUrl: string, token: string, requestId: string, body: QuoteSubmission) =>
    requestJson<GarageRequest>(
      baseUrl,
      `/api/v1/garage/requests/${encodeURIComponent(requestId)}/quotes`,
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),

  // Bookings & chat
  getBookings: (baseUrl: string, token: string, status?: BookingStatus) => {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return requestJson<GarageBooking[]>(baseUrl, `/api/v1/garage/bookings${qs}`, undefined, token);
  },
  getBooking: (baseUrl: string, token: string, bookingId: string) =>
    requestJson<GarageBooking>(baseUrl, `/api/v1/garage/bookings/${encodeURIComponent(bookingId)}`, undefined, token),
  getBookingInvoice: (baseUrl: string, token: string, bookingId: string) =>
    requestJson<InvoiceResponse>(
      baseUrl,
      `/api/v1/garage/bookings/${encodeURIComponent(bookingId)}/invoice`,
      undefined,
      token,
    ),
  acceptBooking: (baseUrl: string, token: string, bookingId: string) =>
    requestJson<GarageBooking>(
      baseUrl,
      `/api/v1/garage/bookings/${encodeURIComponent(bookingId)}/accept`,
      { method: "POST", body: "{}" },
      token,
    ),
  advanceBooking: (baseUrl: string, token: string, bookingId: string, note?: string) =>
    requestJson<GarageBooking>(
      baseUrl,
      `/api/v1/garage/bookings/${encodeURIComponent(bookingId)}/advance`,
      { method: "POST", body: JSON.stringify(note?.trim() ? { note: note.trim() } : {}) },
      token,
    ),
  assignMechanic: (baseUrl: string, token: string, bookingId: string, mechanicId: string | null) =>
    requestJson<GarageBooking>(
      baseUrl,
      `/api/v1/garage/bookings/${encodeURIComponent(bookingId)}/assign`,
      { method: "POST", body: JSON.stringify({ mechanicId }) },
      token,
    ),
  proposeAdditionalWork: (baseUrl: string, token: string, bookingId: string, body: AdditionalWorkInput) =>
    requestJson<unknown>(
      baseUrl,
      `/api/v1/garage/bookings/${encodeURIComponent(bookingId)}/additional-work`,
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  getMessages: (baseUrl: string, token: string, bookingId: string) =>
    requestJson<ChatMessage[]>(
      baseUrl,
      `/api/v1/garage/bookings/${encodeURIComponent(bookingId)}/messages`,
      undefined,
      token,
    ),
  sendMessage: (baseUrl: string, token: string, bookingId: string, text: string) =>
    requestJson<ChatMessage>(
      baseUrl,
      `/api/v1/garage/bookings/${encodeURIComponent(bookingId)}/messages`,
      { method: "POST", body: JSON.stringify({ text }) },
      token,
    ),

  // Team management (owners manage managers & mechanics; managers manage mechanics only)
  getTeam: (baseUrl: string, token: string) =>
    requestJson<TeamMember[]>(baseUrl, "/api/v1/garage/team", undefined, token),
  addTeamMember: (baseUrl: string, token: string, body: TeamMemberInput) =>
    requestJson<TeamWithPassword>(
      baseUrl,
      "/api/v1/garage/team",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  updateTeamMember: (baseUrl: string, token: string, staffId: string, body: TeamMemberInput) =>
    requestJson<TeamMember>(
      baseUrl,
      `/api/v1/garage/team/${encodeURIComponent(staffId)}`,
      { method: "PUT", body: JSON.stringify(body) },
      token,
    ),
  resetTeamPassword: (baseUrl: string, token: string, staffId: string) =>
    requestJson<TeamWithPassword>(
      baseUrl,
      `/api/v1/garage/team/${encodeURIComponent(staffId)}/password-reset`,
      { method: "POST", body: "{}" },
      token,
    ),
};
