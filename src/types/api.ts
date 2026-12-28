export interface SiteComponentItem {
  title?: string;
  text?: string;
  value?: string;
  link?: string;
  imageUrl?: string;
}

export interface SiteComponent {
  id?: string;
  type: string;
  name?: string;
  eyebrow?: string;
  heading?: string;
  body?: string;
  imageUrl?: string;
  primaryLabel?: string;
  primaryUrl?: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
  items: SiteComponentItem[];
}

export interface SitePage {
  slug: string;
  title?: string;
  companyName?: string;
  logoUrl?: string;
  labels: Record<string, string | boolean>;
  components: SiteComponent[];
  services?: ServiceCategory[];
}

export interface ServiceCategory {
  code: string;
  nameEn: string;
  nameAr?: string | null;
  bookingModel: string;
  startingPrice?: number | null;
  descriptionEn?: string | null;
}

export interface Area {
  id: string;
  nameEn: string;
}

export interface Emirate {
  code: string;
  nameEn: string;
  areas?: Area[];
}

export interface GarageEnquiryRequest {
  garageName: string;
  licenceNumber: string;
  contactName: string;
  phone: string;
  email: string;
  emirateCode: string;
  area: string;
  serviceBays: string;
  servicesOffered: string[];
  offersCollectionDelivery: boolean;
  operatesMobileVans: boolean;
  website: string;
}

// ---- Garage Role Hierarchy -----------------------------------------------------------------

export type GarageRole = "GARAGE_OWNER" | "GARAGE_MANAGER" | "MECHANIC";

export const GARAGE_ROLES: GarageRole[] = ["GARAGE_OWNER", "GARAGE_MANAGER", "MECHANIC"];

export const ROLE_RANK: Record<GarageRole, number> = {
  GARAGE_OWNER: 3,
  GARAGE_MANAGER: 2,
  MECHANIC: 1,
};

export const ROLE_META: Record<
  GarageRole,
  {
    code: GarageRole;
    label: string;
    badge: string;
    title: string;
    subtitle: string;
    placeholder: string;
  }
> = {
  GARAGE_OWNER: {
    code: "GARAGE_OWNER",
    label: "Partner",
    badge: "PARTNER",
    title: "Partner Sign In",
    subtitle: "Full workshop control — manage managers, technicians, bookings, quotes, and hours.",
    placeholder: "garage@karevo.ae",
  },
  GARAGE_MANAGER: {
    code: "GARAGE_MANAGER",
    label: "Manager",
    badge: "MANAGER",
    title: "Manager Sign In",
    subtitle: "Manage technicians, bookings, quotes, and hours.",
    placeholder: "manager@yourgarage.ae",
  },
  MECHANIC: {
    code: "MECHANIC",
    label: "Technician",
    badge: "TECHNICIAN",
    title: "Technician Sign In",
    subtitle: "Work on assigned jobs, update status, propose extra work, and chat with customers.",
    placeholder: "technician@yourgarage.ae",
  },
};

export function highestGarageRole(roles: string[] | null | undefined): GarageRole | null {
  const list = roles ?? [];
  if (list.includes("GARAGE_OWNER")) return "GARAGE_OWNER";
  if (list.includes("GARAGE_MANAGER")) return "GARAGE_MANAGER";
  if (list.includes("MECHANIC")) return "MECHANIC";
  return null;
}

export function allowedRolesFor(actualRole: GarageRole | null): GarageRole[] {
  if (!actualRole) return [];
  const rank = ROLE_RANK[actualRole];
  return GARAGE_ROLES.filter((r) => ROLE_RANK[r] <= rank);
}

// ---- Staff Auth & Team ---------------------------------------------------------------------

export interface StaffTokenResponse {
  otpRequired?: false;
  accessToken: string;
  expiresIn: number;
  refreshToken?: string;
  mustChangePassword: boolean;
  user?: StaffProfile;
}

export interface OtpChallengeResponse {
  otpRequired: true;
  challengeId: string;
  destination: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

export type GarageLoginResponse = StaffTokenResponse | OtpChallengeResponse;

export interface StaffProfile {
  id: string;
  fullName: string;
  email: string;
  portal: string;
  roles: string[];
  garageId: string | null;
  mustChangePassword: boolean;
}

export interface TeamMember {
  id: string;
  fullName: string;
  email: string;
  roles: string[];
  active: boolean;
  locked?: boolean;
  garageId?: string | null;
}

export interface TeamMemberInput {
  fullName: string;
  email?: string;
  role: "GARAGE_MANAGER" | "MECHANIC";
  active: boolean;
}

export interface TeamWithPassword {
  staff: TeamMember;
  temporaryPassword: string;
}

// ---- Garage Hub ----------------------------------------------------------------------------

export interface GarageProfile {
  id: string;
  name: string;
  nameAr?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  tradeLicenseNumber?: string | null;
  area?: string | null;
  address?: string | null;
  categoryCodes?: string[];
  brands?: string[];
  driveIn?: boolean;
  mobileService?: boolean;
  pickupDropoff?: boolean;
  pickupFee?: number | null;
  laborRatePerHour?: number | null;
  commissionPercent?: number | null;
  acceptingBookings?: boolean;
  status: string;
  rating?: number | null;
  reviewCount?: number | null;
  verified?: boolean;
  currency?: string;
}

export const DAYS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;
export type Day = (typeof DAYS)[number];

export interface DayHours {
  day: Day;
  open: boolean;
  opensAt?: string | null;
  closesAt?: string | null;
}

export interface OpenStatus {
  hoursSet: boolean;
  openNow: boolean;
  closesAt?: string | null;
  nextOpensAt?: string | null;
}

export interface HoursResponse {
  days: DayHours[];
  status: OpenStatus;
}

export type SlaState = "NOT_STARTED" | "ON_TRACK" | "DUE_SOON" | "BREACHED" | "MET" | "MET_LATE" | "NONE";

export interface SlaClock {
  dueAt?: string | null;
  metAt?: string | null;
  state: SlaState;
}

export interface BookingSla {
  acceptance: SlaClock;
  completion: SlaClock;
  reply: SlaClock;
}

export interface SlaSummary {
  awaitingAcceptance: number;
  acceptanceBreached: number;
  inProgress: number;
  completionBreached: number;
  awaitingReply: number;
  replyBreached: number;
}

export interface VehicleSummary {
  make: string;
  model: string;
  year?: number | null;
  plate?: string | null;
}

export interface QuoteSummary {
  id: string;
  partsAmount: number;
  laborAmount: number;
  pickupFee: number;
  estimatedHours: number;
  status: string;
  expiresAt?: string | null;
  createdAt?: string | null;
}

export interface QuoteSubmission {
  partsAmount: number;
  laborAmount: number;
  pickupFee: number | null;
  estimatedHours: number;
  partsWarrantyMonths: number;
  laborWarrantyMonths: number;
  warrantyTerms: string;
}

export interface GarageRequest {
  id: string;
  title: string;
  categoryCode?: string | null;
  issueDescription: string;
  notes?: string | null;
  deliveryMode: string;
  preferredStart?: string | null;
  area?: string | null;
  vehicle: VehicleSummary;
  mediaUrls: string[];
  status: "AWAITING_QUOTES" | "BOOKED" | "CANCELLED";
  createdAt: string;
  quotesReceived: number;
  maxQuotes: number;
  myQuote?: QuoteSummary | null;
}

export const BOOKING_STATUSES = [
  "CONFIRMED",
  "EN_ROUTE",
  "PICKED_UP",
  "RECEIVED",
  "INSPECTED",
  "IN_PROGRESS",
  "QC",
  "READY",
  "COMPLETED",
  "CANCELLED",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface GarageBooking {
  id: string;
  reference: string;
  status: BookingStatus;
  nextStatus?: BookingStatus | null;
  serviceTitle: string;
  deliveryMode: string;
  scheduledAt?: string | null;
  createdAt: string;
  customerName?: string | null;
  vehicle: VehicleSummary;
  addressLine?: string | null;
  subtotal: number;
  discountAmount: number;
  total: number;
  currency: string;
  acceptedAt?: string | null;
  assignedMechanicId?: string | null;
  assignedMechanicName?: string | null;
  additionalWorkPending: boolean;
  sla: BookingSla;
}

export interface AdditionalWorkInput {
  description: string;
  partsAmount: number;
  laborAmount: number;
  warrantyMonths: number;
  warrantyTerms: string;
}

export interface ChatMessage {
  id: string;
  sender: "CUSTOMER" | "PROVIDER" | "SYSTEM";
  text?: string | null;
  mediaUrl?: string | null;
  createdAt: string;
}

export interface InvoiceLine {
  description: string;
  amount: number;
}

export interface InvoiceIssuerBlock {
  legalName?: string | null;
  trn?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  provisional?: boolean;
}

export interface InvoicePlatformBlock {
  name?: string | null;
  legalName?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  trn?: string | null;
}

export interface InvoiceCustomer {
  name?: string | null;
  mobile?: string | null;
  email?: string | null;
}

export interface InvoiceVehicle {
  label?: string | null;
  plate?: string | null;
  vin?: string | null;
}

export interface PaymentResponse {
  id: string;
  purpose: "DEPOSIT" | "BALANCE" | string;
  method: "CARD" | "APPLE_PAY" | string;
  status: string;
  amount: number;
  currency?: string;
  gatewayReference?: string | null;
  createdAt?: string | null;
}

export interface InvoiceResponse {
  invoiceNumber?: string | null;
  bookingReference?: string | null;
  providerName?: string | null;
  currency?: string;
  lines?: InvoiceLine[];
  subtotal: number;
  vatPercent?: number;
  vatAmount: number;
  total: number;
  depositRequired?: number;
  paid: number;
  balanceDue: number;
  payments?: PaymentResponse[];
  issuedAt?: string | null;
  status?: BookingStatus;
  issuer?: InvoiceIssuerBlock | null;
  platform?: InvoicePlatformBlock | null;
  customer?: InvoiceCustomer | null;
  vehicle?: InvoiceVehicle | null;
}
