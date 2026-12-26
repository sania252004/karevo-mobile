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
