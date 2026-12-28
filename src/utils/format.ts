import type { Day } from "../types/api";

export const STATUS_LABELS: Record<string, string> = {
  CONFIRMED: "Confirmed",
  EN_ROUTE: "En Route",
  PICKED_UP: "Picked Up",
  RECEIVED: "Received",
  INSPECTED: "Inspected",
  IN_PROGRESS: "In Progress",
  QC: "Quality Check",
  READY: "Ready",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  AWAITING_QUOTES: "Awaiting Quotes",
  BOOKED: "Booked",
  VERIFIED: "Verified",
  PENDING: "Pending",
  UNDER_REVIEW: "Under Review",
  REJECTED: "Rejected",
  SUSPENDED: "Suspended",
};

export const DAY_LABELS: Record<Day, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

export const DELIVERY_LABELS: Record<string, string> = {
  DRIVE_IN: "Drive-in",
  MOBILE: "Mobile Service",
  VALET: "Pickup & Delivery",
};

export function humanize(code: string | null | undefined, map?: Record<string, string>): string {
  if (!code) return "";
  if (map && map[code]) return map[code];
  return STATUS_LABELS[code] ?? code.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatMoney(amount: number | null | undefined, currency = "AED"): string {
  const num = Number(amount ?? 0);
  return `${currency} ${num.toLocaleString("en-AE", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-AE", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-AE", { hour: "2-digit", minute: "2-digit" });
}

/** Normalizes a mobile number to canonical digits (UAE 05x / 5x -> 9715x). */
export function normalizePhoneDigits(raw: string | null | undefined): string {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("0")) digits = `971${digits.slice(1)}`;
  else if (digits.length === 9 && digits.startsWith("5")) digits = `971${digits}`;
  return digits;
}

/** Maps a technician's mobile number to a valid internal login alias for the backend API. */
export function phoneToTechEmail(raw: string | null | undefined): string {
  const digits = normalizePhoneDigits(raw);
  return digits ? `tech.${digits}@karevo.tech` : "";
}

/** Extracts the display mobile number from an internal technician alias, or null for real emails. */
export function techEmailToPhone(email: string | null | undefined): string | null {
  const m = /^tech\.(\d+)@karevo\.tech$/i.exec(String(email ?? "").trim());
  return m ? `+${m[1]}` : null;
}

/** Formats a staff member's login identifier for display (phone for technicians, email otherwise). */
export function formatStaffContact(email: string | null | undefined): string {
  return techEmailToPhone(email) ?? String(email ?? "");
}
