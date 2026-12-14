import { z } from "zod";
import { objectIdSchema } from "./content.js";
import { isArabicName, isLatinName } from "./membership.js";

/**
 * Membership entitlement: who is a member, until when, and whether staff suspended them. This is
 * separate from the application review and from payment. Status is always computed from the dates
 * at request time, so a delayed worker can never leave someone looking active.
 */

export const MEMBERSHIP_STATUSES = ["active", "expired", "suspended"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

/** Days before the end date that a reminder email goes out (Malek, 23 Nov 2026). */
export const EXPIRY_REMINDER_DAYS = [30, 14, 3] as const;

export const MEMBER_PAGE_SIZE = 25;
export const MEMBER_REASON_MAX = 500;
const DAY_MS = 86_400_000;
const RIYADH_OFFSET_MS = 3 * 3_600_000;

/** AS-YYYY-NNNNN (Malek, 23 Nov 2026). Permanent once issued. */
export function formatMemberNumber(year: number, sequence: number): string {
  return `AS-${String(year)}-${String(sequence).padStart(5, "0")}`;
}

/** The calendar date (YYYY-MM-DD) of an instant in Riyadh (UTC+3, no daylight saving). */
export function riyadhDate(at: Date): string {
  return new Date(at.getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant a membership ending on `date` stops: midnight in Riyadh after that day (exclusive). */
export function endOfRiyadhDay(date: string): Date {
  return new Date(`${date}T21:00:00.000Z`);
}

/** The last day a membership counts, for an exclusive end instant. */
export function lastDay(endsAt: Date): string {
  return riyadhDate(new Date(endsAt.getTime() - 1));
}

export function membershipStatus(m: { endsAt: Date; suspendedAt?: Date | null }, now: Date): MembershipStatus {
  if (m.suspendedAt) return "suspended";
  return now.getTime() < m.endsAt.getTime() ? "active" : "expired";
}

/** Whole days left, rounded up: the last day counts as 1, and an ended membership as 0. */
export function daysLeft(endsAt: Date, now: Date): number {
  return Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS));
}

/** The reminder due with `left` days to go: the tightest threshold reached, or null. */
export function reminderThreshold(left: number): number | null {
  if (left <= 0) return null;
  return [...EXPIRY_REMINDER_DAYS].sort((a, b) => a - b).find((d) => left <= d) ?? null;
}

const both = z.object({ ar: z.string(), en: z.string() });
const day = z.iso.date();

/** The member's own view. */
export const memberMembershipSchema = z.object({
  memberNumber: z.string(),
  name: both,
  plan: both,
  status: z.enum(MEMBERSHIP_STATUSES),
  startsOn: day,
  endsOn: day,
  daysLeft: z.number(),
  /** Only an active membership can download a card. */
  canDownload: z.boolean(),
  /** Activated by a simulated payment: not a real, paid membership. */
  test: z.boolean(),
});
export type MemberMembership = z.infer<typeof memberMembershipSchema>;
export const memberPaymentSchema = z.object({ paidAt: z.string(), amountMinor: z.number(), currency: z.literal("SAR"), months: z.number(), plan: z.string(), simulated: z.boolean() });
export type MemberPayment = z.infer<typeof memberPaymentSchema>;
export const memberMembershipResponseSchema = z.object({ membership: memberMembershipSchema.nullable(), payments: z.array(memberPaymentSchema) });

/** The only fields public QR verification shows (Malek, 23 Nov 2026): no photo, contact or payment data. */
export const verificationSchema = z
  .object({
    name: both,
    memberNumber: z.string(),
    plan: both,
    status: z.enum(MEMBERSHIP_STATUSES),
    endsOn: day,
    test: z.boolean(),
  })
  .strict();
export type Verification = z.infer<typeof verificationSchema>;

export const cardTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const MEMBER_FILTERS = ["all", ...MEMBERSHIP_STATUSES] as const;
export type MemberFilter = (typeof MEMBER_FILTERS)[number];

export const memberListQuerySchema = z.object({
  status: z.enum(MEMBER_FILTERS).default("all"),
  q: z.string().trim().max(80).default(""),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type MemberListQuery = z.infer<typeof memberListQuerySchema>;

export const adminMemberRowSchema = z.object({
  id: z.string(),
  memberNumber: z.string(),
  name: both,
  email: z.string(),
  plan: both,
  status: z.enum(MEMBERSHIP_STATUSES),
  endsOn: day,
  test: z.boolean(),
});
export type AdminMemberRow = z.infer<typeof adminMemberRowSchema>;

export const adminMemberListSchema = z.object({
  items: z.array(adminMemberRowSchema),
  page: z.number(),
  pages: z.number(),
  total: z.number(),
  counts: z.object({ all: z.number(), active: z.number(), expired: z.number(), suspended: z.number() }),
});
export type AdminMemberList = z.infer<typeof adminMemberListSchema>;

export const MEMBER_ACTIONS = ["created", "suspended", "reinstated", "extended", "card_reissued", "details_changed"] as const;
export type MemberAction = (typeof MEMBER_ACTIONS)[number];

export const adminMemberSchema = adminMemberRowSchema.extend({
  version: z.number(),
  applicationId: z.string(),
  startsOn: day,
  daysLeft: z.number(),
  suspendedAt: z.string().nullable(),
  suspendReason: z.string().nullable(),
  cardVersion: z.number(),
  /** The member photo printed on the card (private: administrators and the member only). */
  photo: z.object({ id: z.string() }).nullable(),
  periods: z.array(z.object({ startsOn: day, endsOn: day, source: z.enum(["extension", "payment"]), reason: z.string().nullable() })),
  history: z.array(z.object({ at: z.string(), action: z.enum(MEMBER_ACTIONS), reason: z.string().nullable(), actorEmail: z.string().nullable() })),
});
export type AdminMember = z.infer<typeof adminMemberSchema>;

const reason = z.string().trim().min(1, "required").max(MEMBER_REASON_MAX, "too_long");
export const memberActionSchema = z.object({ version: z.number().int().min(0), reason }).strict();
export const extendMemberSchema = z.object({ version: z.number().int().min(0), until: z.iso.date("date"), reason }).strict();

const cardName = (check: (s: string) => boolean, code: string) => z.string().trim().min(1, "required").max(120, "too_long").refine(check, code);
/** Corrects what the card prints. Changing it reissues the card, so copies with the old details stop verifying. */
export const memberDetailsSchema = z
  .object({
    version: z.number().int().min(0),
    name: z.object({ ar: cardName(isArabicName, "name_ar"), en: cardName(isLatinName, "name_en") }).strict(),
    /** A newly uploaded member photo, or "" to keep the current one. */
    photoId: z.union([z.literal(""), objectIdSchema]),
    reason,
  })
  .strict();
export type MemberDetailsInput = z.infer<typeof memberDetailsSchema>;

// ---------- Email delivery (administrators) ----------

export const EMAIL_PAGE_SIZE = 25;
export const emailListQuerySchema = z.object({
  status: z.enum(["failed", "pending"]).default("failed"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const adminEmailListSchema = z.object({
  items: z.array(z.object({ id: z.string(), to: z.string(), locale: z.string(), template: z.string(), subject: z.string(), attempts: z.number(), lastError: z.string().nullable(), createdAt: z.string() })),
  page: z.number(),
  pages: z.number(),
  total: z.number(),
  counts: z.object({ failed: z.number(), pending: z.number() }),
});
export type AdminEmailList = z.infer<typeof adminEmailListSchema>;
