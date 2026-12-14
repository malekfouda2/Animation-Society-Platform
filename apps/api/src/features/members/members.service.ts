import {
  MEMBER_ACTIONS,
  MEMBER_PAGE_SIZE,
  daysLeft,
  endOfRiyadhDay,
  formatMemberNumber,
  lastDay,
  membershipStatus,
  proratedFee,
  reminderThreshold,
  riyadhDate,
  type AdminMember,
  type AdminMemberList,
  type AdminMemberRow,
  type MemberAction,
  type MemberDetailsInput,
  type MemberListQuery,
  type MemberMembership,
  type MemberPayment,
  type Verification,
} from "@as/contracts";
import mongoose, { type ClientSession } from "mongoose";
import { HttpError } from "../../http/errors.js";
import { AuditEvent, audit } from "../audit/audit.model.js";
import type { AuthenticatedSession } from "../auth/auth.service.js";
import { User } from "../auth/auth.models.js";
import { digest, randomToken, type SecretBox } from "../auth/secrets.js";
import { Email } from "../email/email.model.js";
import type { Mailer } from "../email/email.service.js";
import type { MembershipActivation } from "../membership/membership.service.js";
import { MediaAsset } from "../media/media.model.js";
import { PaymentOrder } from "../payments/payment.model.js";
import type { CardData } from "./card.renderer.js";
import { MemberCounter, Membership, MembershipPeriod, WorkerLease } from "./members.models.js";

type Localized = { ar: string; en: string };

interface MembershipDoc {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  memberNumber: string;
  email: string;
  name: Localized;
  plan: Localized;
  planKey: string;
  photoId: mongoose.Types.ObjectId | null;
  startsAt: Date;
  endsAt: Date;
  suspendedAt: Date | null;
  suspendReason: string | null;
  cardTokenHash: string;
  cardTokenSealed: string;
  cardVersion: number;
  test: boolean;
  version: number;
}

const STALE = "This member changed since you opened the page; reload to see the latest";
const MAX_EMAIL_ATTEMPTS = 5;
const EMAIL_RETRY_AFTER_MS = 2 * 60_000;
const CSV_LIMIT = 5000;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === 11000;
}

/** Quotes a CSV cell and stops spreadsheets from running it as a formula. */
export function csvCell(value: string): string {
  const safe = /^[\s]*[=+\-@]/.test(value) || /^[\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface MembersServiceDeps {
  mailer: Mailer;
  publicOrigin: string;
  box: SecretBox;
  /** Reads a stored member photo (media service). */
  photos: { memberPhotoBytes(id: string): Promise<Buffer | null> };
  renderCard: (data: CardData) => Promise<Buffer>;
  now?: () => Date;
}

export function createMembersService({ mailer, publicOrigin, box, photos, renderCard, now = () => new Date() }: MembersServiceDeps) {
  const transaction = <T>(fn: (session: ClientSession) => Promise<T>) => mongoose.connection.transaction(fn);
  const newToken = () => {
    const token = randomToken();
    return { cardTokenHash: digest(token), cardTokenSealed: box.seal(token) };
  };

  function toRow(d: MembershipDoc, at: Date): AdminMemberRow {
    return {
      id: String(d._id),
      memberNumber: d.memberNumber,
      name: { ar: d.name.ar, en: d.name.en },
      email: d.email,
      plan: { ar: d.plan.ar, en: d.plan.en },
      status: membershipStatus(d, at),
      endsOn: lastDay(d.endsAt),
      test: d.test,
    };
  }

  function statusFilter(status: MemberListQuery["status"], at: Date): Record<string, unknown> {
    if (status === "suspended") return { suspendedAt: { $ne: null } };
    if (status === "active") return { suspendedAt: null, endsAt: { $gt: at } };
    if (status === "expired") return { suspendedAt: null, endsAt: { $lte: at } };
    return {};
  }

  function searchFilter(q: string): Record<string, unknown> {
    if (!q) return {};
    const re = new RegExp(escapeRegex(q), "i");
    return { $or: [{ memberNumber: re }, { "name.ar": re }, { "name.en": re }, { email: re }] };
  }

  /**
   * One audited change, conditional on the version the administrator saw, so two people acting at
   * once cannot both win.
   */
  async function change(auth: AuthenticatedSession, id: string, version: number, opts: {
    guard: Record<string, unknown>;
    refused: string;
    set: (current: MembershipDoc) => Record<string, unknown>;
    action: Exclude<MemberAction, "created">;
    reason: string;
    meta?: (current: MembershipDoc) => Record<string, string | number | boolean | null>;
    during?: (current: MembershipDoc, session: ClientSession, at: Date) => Promise<void>;
  }): Promise<void> {
    if (!mongoose.isValidObjectId(id)) throw new HttpError("not_found", "Member not found");
    const at = now();
    await transaction(async (session) => {
      const current = await Membership.findById(id, null, { session }).lean<MembershipDoc>();
      if (!current) throw new HttpError("not_found", "Member not found");
      if (current.version !== version) throw new HttpError("conflict", STALE);
      const updated = await Membership.findOneAndUpdate(
        { _id: id, version, ...opts.guard },
        { $set: { ...opts.set(current), updatedAt: at }, $inc: { version: 1 } },
        { session, returnDocument: "after" },
      ).lean();
      if (!updated) throw new HttpError("conflict", opts.refused);
      await opts.during?.(current, session, at);
      await audit({ actorId: auth.userId, actorKind: "user", action: `membership.${opts.action}`, targetType: "membership", targetId: id, reason: opts.reason, meta: opts.meta?.(current) ?? {} }, at, session);
    });
  }

  const service = {
    // ---------- The member ----------

    async mine(userId: string): Promise<MemberMembership | null> {
      const d = await Membership.findOne({ userId }).lean<MembershipDoc>();
      if (!d) return null;
      const at = now();
      const status = membershipStatus(d, at);
      return {
        memberNumber: d.memberNumber,
        name: { ar: d.name.ar, en: d.name.en },
        plan: { ar: d.plan.ar, en: d.plan.en },
        status,
        startsOn: riyadhDate(d.startsAt),
        endsOn: lastDay(d.endsAt),
        daysLeft: daysLeft(d.endsAt, at),
        canDownload: status === "active",
        test: d.test,
      };
    },

    /** The member's own PDF card. Refused unless the membership is active right now. */
    async card(userId: string): Promise<{ pdf: Buffer; filename: string }> {
      const d = await Membership.findOne({ userId }).lean<MembershipDoc>();
      if (!d) throw new HttpError("not_found", "No membership yet");
      if (membershipStatus(d, now()) !== "active") throw new HttpError("forbidden", "A card is available only while the membership is active");
      const photo = d.photoId ? await photos.memberPhotoBytes(String(d.photoId)) : null;
      const pdf = await renderCard({
        name: d.name,
        plan: d.plan,
        memberNumber: d.memberNumber,
        startsOn: riyadhDate(d.startsAt),
        endsOn: lastDay(d.endsAt),
        verifyUrl: `${publicOrigin}/verify/${box.open(d.cardTokenSealed)}`,
        photo,
        sample: d.test,
      });
      return { pdf, filename: `animation-society-card-${d.memberNumber}.pdf` };
    },

    // ---------- Public verification ----------

    /** Live status for a QR token. Unknown and replaced tokens are indistinguishable (404). */
    async verify(token: string): Promise<Verification> {
      const d = await Membership.findOne({ cardTokenHash: digest(token) }).lean<MembershipDoc>();
      if (!d) throw new HttpError("not_found", "This card could not be verified");
      return {
        name: { ar: d.name.ar, en: d.name.en },
        memberNumber: d.memberNumber,
        plan: { ar: d.plan.ar, en: d.plan.en },
        status: membershipStatus(d, now()),
        endsOn: lastDay(d.endsAt),
        test: d.test,
      };
    },

    // ---------- Administrators ----------

    async adminList(q: MemberListQuery): Promise<AdminMemberList> {
      const at = now();
      const search = searchFilter(q.q);
      const filter = { ...statusFilter(q.status, at), ...search };
      const [total, docs, all, active, expired, suspended] = await Promise.all([
        Membership.countDocuments(filter),
        Membership.find(filter).sort({ memberNumber: -1 }).skip((q.page - 1) * MEMBER_PAGE_SIZE).limit(MEMBER_PAGE_SIZE).lean<MembershipDoc[]>(),
        Membership.countDocuments(search),
        Membership.countDocuments({ ...statusFilter("active", at), ...search }),
        Membership.countDocuments({ ...statusFilter("expired", at), ...search }),
        Membership.countDocuments({ ...statusFilter("suspended", at), ...search }),
      ]);
      return { items: docs.map((d) => toRow(d, at)), page: q.page, pages: Math.max(1, Math.ceil(total / MEMBER_PAGE_SIZE)), total, counts: { all, active, expired, suspended } };
    },

    async adminGet(id: string): Promise<AdminMember> {
      if (!mongoose.isValidObjectId(id)) throw new HttpError("not_found", "Member not found");
      const d = await Membership.findById(id).lean<MembershipDoc>();
      if (!d) throw new HttpError("not_found", "Member not found");
      const at = now();
      const [periods, events] = await Promise.all([
        MembershipPeriod.find({ membershipId: d._id }).sort({ at: 1, _id: 1 }).limit(200).lean(),
        AuditEvent.find({ targetType: "membership", targetId: id }).sort({ at: -1, _id: -1 }).limit(100).lean(),
      ]);
      const actorIds = [...new Set(events.flatMap((e) => (e.actorId ? [String(e.actorId)] : [])))];
      const emails = new Map((await User.find({ _id: { $in: actorIds } }, { email: 1 }).lean()).map((u) => [String(u._id), u.email]));
      const known = new Set<string>(MEMBER_ACTIONS);
      return {
        ...toRow(d, at),
        version: d.version,
        applicationId: String(d.applicationId),
        startsOn: riyadhDate(d.startsAt),
        daysLeft: daysLeft(d.endsAt, at),
        suspendedAt: d.suspendedAt?.toISOString() ?? null,
        suspendReason: d.suspendReason,
        cardVersion: d.cardVersion,
        photo: d.photoId ? { id: String(d.photoId) } : null,
        periods: periods.map((p) => ({ startsOn: riyadhDate(p.startsAt), endsOn: lastDay(p.endsAt), source: p.source, reason: p.reason ?? null })),
        history: events.flatMap((e) => {
          const action = e.action.replace(/^membership\./, "");
          if (!known.has(action)) return [];
          return [{ at: e.at.toISOString(), action: action as MemberAction, reason: e.reason ?? null, actorEmail: e.actorId ? emails.get(String(e.actorId)) ?? null : null }];
        }),
      };
    },

    async suspend(auth: AuthenticatedSession, id: string, version: number, reason: string): Promise<AdminMember> {
      await change(auth, id, version, { guard: { suspendedAt: null }, refused: "This member is already suspended", set: () => ({ suspendedAt: now(), suspendReason: reason }), action: "suspended", reason });
      return service.adminGet(id);
    },

    async reinstate(auth: AuthenticatedSession, id: string, version: number, reason: string): Promise<AdminMember> {
      await change(auth, id, version, { guard: { suspendedAt: { $ne: null } }, refused: "This member isn't suspended", set: () => ({ suspendedAt: null, suspendReason: null }), action: "reinstated", reason });
      return service.adminGet(id);
    },

    /** Extends without payment (Malek, 23 Nov 2026): always with a reason and a recorded period. */
    async extend(auth: AuthenticatedSession, id: string, version: number, until: string, reason: string): Promise<AdminMember> {
      const endsAt = endOfRiyadhDay(until);
      const existing = mongoose.isValidObjectId(id) ? await Membership.findById(id, { endsAt: 1 }).lean() : null;
      if (existing && endsAt.getTime() <= existing.endsAt.getTime()) throw new HttpError("validation_failed", "Choose a date after the current end date", { until: ["extend_after"] });
      await change(auth, id, version, {
        guard: {},
        refused: STALE,
        set: () => ({ endsAt }),
        action: "extended",
        reason,
        meta: (c) => ({ endsBefore: lastDay(c.endsAt), endsAfter: until }),
        during: async (c, session, at) => {
          // An expired membership resumes from today rather than back-dating the gap.
          const startsAt = c.endsAt.getTime() > at.getTime() ? c.endsAt : at;
          await MembershipPeriod.create([{ membershipId: c._id, startsAt, endsAt, source: "extension", sourceKey: `extension:${id}:${String(version)}`, reason, actorId: auth.userId, at }], { session });
        },
      });
      return service.adminGet(id);
    },

    /** Issues a new QR token. Every earlier printed or downloaded card stops verifying. */
    async reissue(auth: AuthenticatedSession, id: string, version: number, reason: string): Promise<AdminMember> {
      await change(auth, id, version, {
        guard: {},
        refused: STALE,
        set: (c) => ({ ...newToken(), cardVersion: c.cardVersion + 1 }),
        action: "card_reissued",
        reason,
        meta: (c) => ({ cardVersion: c.cardVersion + 1 }),
      });
      return service.adminGet(id);
    },

    /**
     * Corrects the name or photo the card prints, and reissues the card so copies with the old
     * details stop verifying. A new photo must be a private member photo uploaded by this
     * administrator or by the member.
     */
    async updateDetails(auth: AuthenticatedSession, id: string, input: MemberDetailsInput): Promise<AdminMember> {
      if (input.photoId) {
        const owner = mongoose.isValidObjectId(id) ? await Membership.findById(id, { userId: 1 }).lean() : null;
        const uploaders = [auth.userId, ...(owner ? [String(owner.userId)] : [])];
        const ok = await MediaAsset.exists({ _id: input.photoId, purpose: "member_photo", createdBy: { $in: uploaders } });
        if (!ok) throw new HttpError("validation_failed", "Upload the photo again", { photoId: ["photo"] });
      }
      await change(auth, id, input.version, {
        guard: {},
        refused: STALE,
        set: (c) => ({ name: input.name, ...(input.photoId ? { photoId: input.photoId } : {}), ...newToken(), cardVersion: c.cardVersion + 1 }),
        action: "details_changed",
        reason: input.reason,
        meta: (c) => ({ nameChanged: c.name.ar !== input.name.ar || c.name.en !== input.name.en, photoChanged: input.photoId !== "", cardVersion: c.cardVersion + 1 }),
      });
      return service.adminGet(id);
    },

    /** CSV of the filtered members. Holds no phone, photo, birth date or payment data. */
    async exportCsv(auth: AuthenticatedSession, q: MemberListQuery): Promise<string> {
      const at = now();
      const docs = await Membership.find({ ...statusFilter(q.status, at), ...searchFilter(q.q) }).sort({ memberNumber: 1 }).limit(CSV_LIMIT).lean<MembershipDoc[]>();
      await audit({ actorId: auth.userId, actorKind: "user", action: "membership.exported", targetType: "membership", targetId: "export", meta: { rows: docs.length, status: q.status, filtered: q.q !== "" } }, at);
      const head = ["Member number", "Name (Arabic)", "Name (English)", "Email", "Plan", "Status", "Start", "End", "Test"];
      const rows = docs.map((d) => [d.memberNumber, d.name.ar, d.name.en, d.email, d.plan.en, membershipStatus(d, at), riyadhDate(d.startsAt), lastDay(d.endsAt), d.test ? "yes" : "no"]);
      // The byte-order mark makes Excel read the Arabic names correctly.
      return `\uFEFF${[head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
    },

    // ---------- Activation ----------

    /**
     * Creates the membership inside the caller's transaction, once an application is both approved
     * and paid. The period is unique on its payment order, so one payment can never grant twice.
     * It runs from today to the end of the current financial year.
     */
    async activate(session: ClientSession, input: MembershipActivation): Promise<{ memberNumber: string }> {
      // The membership counts from the payment date and runs to the end of that financial year.
      const { at, startsAt } = input;
      const endsAt = endOfRiyadhDay(proratedFee(0, startsAt).periodEnd);
      const year = Number(riyadhDate(at).slice(0, 4));
      const counter = await MemberCounter.findOneAndUpdate({ _id: year }, { $inc: { seq: 1 } }, { session, upsert: true, returnDocument: "after" }).lean();
      const memberNumber = formatMemberNumber(year, counter.seq);
      const [doc] = await Membership.create([{
        userId: input.userId, applicationId: input.applicationId, memberNumber, email: input.email,
        name: input.name, plan: input.plan, planKey: input.planKey, photoId: input.photoId,
        startsAt, endsAt, ...newToken(), test: input.simulated, version: 0, createdAt: at, updatedAt: at,
      }], { session });
      if (!doc) throw new Error("membership not created");
      await MembershipPeriod.create([{ membershipId: doc._id, startsAt, endsAt, source: "payment", sourceKey: `order:${input.orderId}`, reason: null, at }], { session });
      await audit({ actorId: null, actorKind: "system", action: "membership.created", targetType: "membership", targetId: String(doc._id), meta: { memberNumber, orderId: input.orderId, simulated: input.simulated } }, at, session);
      return { memberNumber };
    },

    /** The member's own payments, newest first. */
    async payments(userId: string): Promise<MemberPayment[]> {
      const orders = await PaymentOrder.find({ userId, status: "succeeded" }).sort({ paidAt: -1 }).limit(100).lean();
      return orders.flatMap((o) => (o.paidAt ? [{ paidAt: o.paidAt.toISOString(), amountMinor: o.amountMinor, currency: "SAR" as const, months: o.months, plan: o.planKey, simulated: o.simulated }] : []));
    },

    // ---------- Background jobs ----------

    /** Takes a named lease; false when another worker holds it. */
    async acquireLease(name: string, ms: number): Promise<boolean> {
      const at = now();
      try {
        // A held lease doesn't match the filter, so the upsert collides on _id and lands in the catch.
        await WorkerLease.findOneAndUpdate({ _id: name, until: { $lte: at } }, { $set: { until: new Date(at.getTime() + ms) } }, { upsert: true });
        return true;
      } catch (err) {
        if (isDuplicateKey(err)) return false;
        throw err;
      }
    },

    async releaseLease(name: string): Promise<void> {
      await WorkerLease.updateOne({ _id: name }, { $set: { until: new Date(0) } });
    },

    /**
     * Queues the expiry reminder each active member is due. The key includes the end date and the
     * threshold, so a repeat run sends nothing and an extended membership gets fresh reminders.
     */
    async sendExpiryReminders(): Promise<number> {
      const at = now();
      const horizon = new Date(at.getTime() + 30 * 86_400_000);
      const due = await Membership.find({ suspendedAt: null, endsAt: { $gt: at, $lte: horizon } }).sort({ endsAt: 1 }).limit(5000).lean<MembershipDoc[]>();
      let sent = 0;
      for (const d of due) {
        const threshold = reminderThreshold(daysLeft(d.endsAt, at));
        if (threshold === null) continue;
        const user = await User.findById(d.userId, { email: 1, name: 1, locale: 1 }).lean();
        if (!user) continue;
        try {
          const id = await mailer.queue(user.email, user.locale, {
            template: "membership_expiry",
            vars: { name: user.name, link: `${publicOrigin}/${user.locale}/member/membership`, endsOn: lastDay(d.endsAt), days: daysLeft(d.endsAt, at) },
          }, { dedupeKey: `membership-expiry:${String(d._id)}:${d.endsAt.toISOString()}:${String(threshold)}` });
          await mailer.deliver(id);
          sent += 1;
        } catch (err) {
          if (!isDuplicateKey(err)) throw err;
        }
      }
      return sent;
    },

    /** Retries emails left pending by a crash or provider failure, then marks them failed. */
    async retryEmails(): Promise<{ retried: number; failed: number }> {
      const at = now();
      const failed = await Email.updateMany({ status: "pending", attempts: { $gte: MAX_EMAIL_ATTEMPTS } }, { $set: { status: "failed" } });
      const pending = await Email.find({ status: "pending", attempts: { $lt: MAX_EMAIL_ATTEMPTS }, createdAt: { $lt: new Date(at.getTime() - EMAIL_RETRY_AFTER_MS) } }, { _id: 1 }).sort({ createdAt: 1 }).limit(200).lean();
      for (const e of pending) await mailer.deliver(String(e._id));
      return { retried: pending.length, failed: failed.modifiedCount };
    },
  };
  return service;
}

export type MembersService = ReturnType<typeof createMembersService>;
