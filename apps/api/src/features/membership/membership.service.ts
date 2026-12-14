import {
  APPLICATION_PAGE_SIZE,
  APPLICATION_STATES,
  EDITABLE_STATES,
  formatPrice,
  NO_RULES,
  phoneSchema,
  proratedFee,
  riyadhDate,
  reapplyDate,
  submitIssues,
  type PlanRules,
  type AdminApplication,
  type AdminApplicationList,
  type AdminPlan,
  type ApplicationAction,
  type ApplicationAnswers,
  type ApplicationListQuery,
  type ApplicationState,
  type Locale,
  type MemberApplication,
  type PlanFields,
  type PlanSnapshot,
  type RecordDonationInput,
  type PublicPlan,
  type SaveApplicationInput,
} from "@as/contracts";
import mongoose, { type ClientSession } from "mongoose";
import { HttpError } from "../../http/errors.js";
import { audit } from "../audit/audit.model.js";
import type { AuthenticatedSession } from "../auth/auth.service.js";
import { User } from "../auth/auth.models.js";
import type { Mailer } from "../email/email.service.js";
import type { EmailTemplate } from "../email/email.templates.js";
import { PaymentOrder } from "../payments/payment.model.js";
import { Application, ApplicationEvent, MembershipPlan } from "./membership.models.js";

type Localized = { ar: string; en: string };

interface PlanDoc {
  _id: mongoose.Types.ObjectId;
  key: string;
  name: Localized;
  summary: Localized;
  eligibility: Localized;
  priceMinor: number;
  currency: "SAR";
  durationMonths: number;
  enabled: boolean;
  rules?: Partial<PlanRules>;
  demo: boolean;
  sortOrder: number;
  version: number;
  updatedAt: Date;
}

interface PaymentInfo {
  orderId: mongoose.Types.ObjectId;
  amountMinor: number;
  currency: "SAR";
  months: number;
  paidAt: Date;
  simulated: boolean;
}

/** What creating the membership needs; implemented by the members service. */
export interface MembershipActivation {
  userId: string;
  email: string;
  applicationId: string;
  name: Localized;
  plan: Localized;
  planKey: string;
  photoId: string | null;
  orderId: string;
  simulated: boolean;
  /** The payment date: the membership counts from the day the applicant paid (Malek, 24 Nov 2026). */
  startsAt: Date;
  at: Date;
}

interface ApplicationDoc {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  email: string;
  status: ApplicationState;
  planId: mongoose.Types.ObjectId | null;
  planSnapshot: PlanSnapshot | null;
  answers: Omit<ApplicationAnswers, "fullNameEn" | "photoId" | "specialization" | "studentProofId" | "birthDate" | "memberSince"> & {
    fullNameEn?: string;
    photoId: mongoose.Types.ObjectId | null;
    studentProofId?: mongoose.Types.ObjectId | null;
    birthDate?: string;
    memberSince?: string;
    specialization: ApplicationAnswers["specialization"];
  };
  payment?: PaymentInfo | null;
  paymentAttempt?: number;
  activatedAt?: Date | null;
  donation?: { amountMinor: number; receivedOn: string; reference: string; recordedAt: Date } | null;
  staffMessage: string | null;
  submittedAt: Date | null;
  decidedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

interface EventDoc {
  action: ApplicationAction;
  from: ApplicationState | null;
  to: ApplicationState;
  actorId: mongoose.Types.ObjectId | null;
  actorKind: "member" | "staff" | "cli" | "system";
  message: string | null;
  at: Date;
}

const STALE = "This application changed since you opened it; reload to see the latest version";

function toPublicPlan(p: PlanDoc): PublicPlan {
  return {
    id: String(p._id),
    key: p.key,
    name: { ar: p.name.ar, en: p.name.en },
    summary: { ar: p.summary.ar, en: p.summary.en },
    eligibility: { ar: p.eligibility.ar, en: p.eligibility.en },
    priceMinor: p.priceMinor,
    currency: p.currency,
    durationMonths: p.durationMonths,
    rules: rulesOf(p),
    demo: p.demo,
  };
}

/** Plans saved before rules existed have none. */
function rulesOf(p: { rules?: Partial<PlanRules> | null }): PlanRules {
  return { ...NO_RULES, ...(p.rules ?? {}) };
}

function toAdminPlan(p: PlanDoc): AdminPlan {
  return { ...toPublicPlan(p), enabled: p.enabled, sortOrder: p.sortOrder, version: p.version, updatedAt: p.updatedAt.toISOString() };
}

function answersOf(doc: ApplicationDoc): ApplicationAnswers {
  return {
    fullName: doc.answers.fullName,
    fullNameEn: doc.answers.fullNameEn ?? "",
    phone: doc.answers.phone,
    city: doc.answers.city,
    specialization: doc.answers.specialization,
    photoId: doc.answers.photoId ? String(doc.answers.photoId) : "",
    birthDate: doc.answers.birthDate ?? "",
    studentProofId: doc.answers.studentProofId ? String(doc.answers.studentProofId) : "",
    memberSince: doc.answers.memberSince ?? "",
  };
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === 11000;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Which transitions staff and applicants may make; anything else is a conflict. */
const FROM: Record<"submit" | "review", readonly ApplicationState[]> = {
  submit: EDITABLE_STATES,
  review: ["submitted"],
};

export interface MembershipServiceDeps {
  mailer: Mailer;
  publicOrigin: string;
  /** Looks up the applicant's own member photo (media service). */
  photos: { ownPhoto(userId: string, id: string): Promise<{ id: string; width: number; height: number } | null> };
  /** Creates the membership inside the caller's transaction (members service). */
  memberships: { activate(session: ClientSession, input: MembershipActivation): Promise<unknown> };
  /** Development only: allows the simulated payment. Never true in production. */
  simulatedPayments?: boolean;
  now?: () => Date;
}

export function createMembershipService({ mailer, publicOrigin, photos, memberships, simulatedPayments = false, now = () => new Date() }: MembershipServiceDeps) {
  const transaction = <T>(fn: (session: ClientSession) => Promise<T>) => mongoose.connection.transaction(fn);
  const memberLink = (locale: Locale) => `${publicOrigin}/${locale}/member/application`;

  async function photoOf(doc: ApplicationDoc) {
    if (!doc.answers.photoId) return null;
    return photos.ownPhoto(String(doc.userId), String(doc.answers.photoId));
  }

  async function history(applicationId: mongoose.Types.ObjectId): Promise<EventDoc[]> {
    // Bounded: an application has a handful of review rounds.
    return ApplicationEvent.find({ applicationId }, { submitted: 0 }).sort({ at: 1, _id: 1 }).limit(200).lean<EventDoc[]>();
  }

  async function proofOf(doc: ApplicationDoc) {
    if (!doc.answers.studentProofId) return null;
    return photos.ownPhoto(String(doc.userId), String(doc.answers.studentProofId));
  }

  function paymentOf(doc: ApplicationDoc) {
    if (!doc.payment) return null;
    const p = doc.payment;
    return { amountMinor: p.amountMinor, currency: p.currency, months: p.months, paidAt: p.paidAt.toISOString(), simulated: p.simulated };
  }

  const yearOf = (d: Date) => Number(riyadhDate(d).slice(0, 4));
  /**
   * Paid in an earlier financial year than now (paid in December, decided in January): that fee
   * covered a year that has ended, so the new year's fee is due before the membership starts.
   */
  const paidForEndedYear = (doc: Pick<ApplicationDoc, "payment">) => Boolean(doc.payment && yearOf(doc.payment.paidAt) < yearOf(now()));

  /** Creates the membership for an application that is both approved and paid. */
  function activate(doc: ApplicationDoc, session: ClientSession, at: Date) {
    const plan = doc.planSnapshot;
    if (!plan || !doc.payment) throw new Error("activation needs a plan and a payment");
    return memberships.activate(session, {
      userId: String(doc.userId),
      email: doc.email,
      applicationId: String(doc._id),
      name: { ar: doc.answers.fullName, en: doc.answers.fullNameEn ?? "" },
      plan: { ar: plan.name.ar, en: plan.name.en },
      planKey: plan.key,
      photoId: doc.answers.photoId ? String(doc.answers.photoId) : null,
      orderId: String(doc.payment.orderId),
      simulated: doc.payment.simulated,
      startsAt: doc.payment.paidAt,
      at,
    });
  }

  /** The payment fields for the application, and the durable order behind them. */
  function newPayment(doc: ApplicationDoc, snapshot: PlanSnapshot) {
    const at = now();
    const fee = proratedFee(snapshot.priceMinor, at);
    const orderId = new mongoose.Types.ObjectId();
    const payment: PaymentInfo = { orderId, amountMinor: fee.amountMinor, currency: snapshot.currency, months: fee.months, paidAt: at, simulated: true };
    const record = (session: ClientSession) => PaymentOrder.create([{
      _id: orderId, userId: doc.userId, applicationId: doc._id, attempt: doc.paymentAttempt ?? 0, planKey: snapshot.key,
      amountMinor: fee.amountMinor, currency: snapshot.currency, months: fee.months, status: "succeeded", provider: "simulated",
      simulated: true, noRefundAcceptedAt: at, paidAt: at, createdAt: at,
    }], { session });
    return { payment, record };
  }

  /**
   * Checks every answer and returns the plan the application goes in with. Once paid, the plan is
   * the one paid for, even if staff have since changed or withdrawn it.
   */
  async function prepare(userId: string) {
    const doc = await Application.findOne({ userId }).lean<ApplicationDoc>();
    if (!doc) throw new HttpError("not_found", "Application not found");
    const answers = answersOf(doc);
    const planId = doc.planId ? String(doc.planId) : "";
    const plan = planId ? await enabledPlan(planId) : null;
    const paidPlan = doc.payment ? doc.planSnapshot : null;
    const rules = paidPlan ? rulesOf(paidPlan) : plan ? rulesOf(plan) : null;
    // The plan's bylaws conditions (age, proof of study, earlier membership) are checked here too.
    const issues = submitIssues(planId, answers, rules, now());
    if (planId && !plan && !paidPlan) issues["planId"] = ["plan_unavailable"];
    if (answers.photoId && !(await photos.ownPhoto(userId, answers.photoId))) issues["answers.photoId"] = ["photo"];
    if (rules?.studentProof && answers.studentProofId && !(await photos.ownPhoto(userId, answers.studentProofId))) issues["answers.studentProofId"] = ["student_proof"];
    if (Object.keys(issues).length > 0) throw new HttpError("validation_failed", "Complete the highlighted answers", issues);
    const snapshot: PlanSnapshot | null = paidPlan ?? (plan ? { ...toPublicPlan(plan), version: plan.version } : null);
    if (!snapshot) throw new HttpError("validation_failed", "Choose a plan", { planId: ["plan"] });
    return { doc, answers, snapshot };
  }

  async function toMember(doc: ApplicationDoc): Promise<MemberApplication> {
    const events = await history(doc._id);
    const snapshot = doc.planSnapshot ? { ...doc.planSnapshot, rules: rulesOf(doc.planSnapshot) } : null;
    const reapplyAt = doc.status === "rejected" && doc.decidedAt ? reapplyDate(doc.decidedAt) : null;
    const canPay = doc.status === "approved" && !doc.activatedAt && paidForEndedYear(doc);
    return {
      id: String(doc._id),
      status: doc.status,
      version: doc.version,
      planId: doc.planId ? String(doc.planId) : "",
      plan: snapshot,
      answers: answersOf(doc),
      photo: await photoOf(doc),
      studentProof: await proofOf(doc),
      staffMessage: doc.status === "needs_changes" || doc.status === "rejected" ? doc.staffMessage : null,
      submittedAt: doc.submittedAt?.toISOString() ?? null,
      decidedAt: doc.decidedAt?.toISOString() ?? null,
      history: events.map((e) => ({ at: e.at.toISOString(), action: e.action, from: e.from, to: e.to, message: e.message })),
      payment: paymentOf(doc),
      canPay,
      due: canPay && snapshot ? { ...proratedFee(snapshot.priceMinor, now()), currency: snapshot.currency } : null,
      reapplyAt: reapplyAt?.toISOString() ?? null,
      canReapply: reapplyAt !== null && now() >= reapplyAt,
    };
  }

  async function enabledPlan(planId: string, session?: ClientSession): Promise<PlanDoc | null> {
    if (!mongoose.isValidObjectId(planId)) return null;
    return MembershipPlan.findOne({ _id: planId, enabled: true }, null, session ? { session } : {}).lean<PlanDoc>();
  }

  /**
   * Applies one review transition atomically: the state and version must still be what the actor
   * saw (so two staff deciding at once cannot both win), the history event, the activity log entry
   * and the applicant's email are written in the same transaction, and the email is sent after.
   */
  async function transition(opts: {
    id: string;
    version: number;
    from: readonly ApplicationState[];
    to: ApplicationState;
    action: ApplicationAction;
    actor: { id: string; kind: "member" | "staff" };
    set?: Record<string, unknown>;
    message?: string | null;
    submitted?: unknown;
    /** Omitted when the change needs no email (the applicant reopening their own application). */
    email?: (user: { name: string; locale: Locale }) => EmailTemplate;
    /** Runs in the same transaction, after the state change and before its history event. */
    during?: (doc: ApplicationDoc, session: ClientSession, at: Date) => Promise<unknown>;
    owner?: string;
    auditMeta?: Record<string, unknown>;
  }): Promise<ApplicationDoc> {
    if (!mongoose.isValidObjectId(opts.id)) throw new HttpError("not_found", "Application not found");
    const at = now();
    let emailId = "";
    const updated = await transaction(async (session) => {
      const current = await Application.findOne({ _id: opts.id, ...(opts.owner ? { userId: opts.owner } : {}) }, null, { session }).lean<ApplicationDoc>();
      if (!current) throw new HttpError("not_found", "Application not found");
      if (current.version !== opts.version) throw new HttpError("conflict", STALE);
      if (!opts.from.includes(current.status)) throw new HttpError("conflict", "This application can't make that change in its current state");
      const doc = await Application.findOneAndUpdate(
        { _id: opts.id, version: opts.version, status: { $in: opts.from } },
        { $set: { ...opts.set, status: opts.to, updatedAt: at }, $inc: { version: 1 } },
        { session, returnDocument: "after" },
      ).lean<ApplicationDoc>();
      if (!doc) throw new HttpError("conflict", STALE);
      await opts.during?.(doc, session, at);
      const [event] = await ApplicationEvent.create(
        [{ applicationId: doc._id, action: opts.action, from: current.status, to: opts.to, actorId: opts.actor.id, actorKind: opts.actor.kind, message: opts.message ?? null, submitted: opts.submitted ?? null, at }],
        { session },
      );
      await audit(
        { actorId: opts.actor.id, actorKind: "user", action: `application.${opts.action}`, targetType: "application", targetId: String(doc._id), ...(opts.message ? { reason: opts.message.slice(0, 500) } : {}), meta: { from: current.status, to: opts.to, ...opts.auditMeta } },
        at,
        session,
      );
      const user = await User.findById(doc.userId, { email: 1, name: 1, locale: 1 }, { session }).lean();
      if (user && opts.email) {
        emailId = await mailer.queue(user.email, user.locale, opts.email({ name: user.name, locale: user.locale }), { session, dedupeKey: `application-event:${String(event?._id)}` });
      }
      return doc;
    });
    if (emailId) await mailer.deliver(emailId);
    return updated;
  }

  function staffOnly(auth: AuthenticatedSession) {
    return { id: auth.userId, kind: "staff" as const };
  }

  return {
    simulatedPayments,

    // ---------- Plans ----------

    async publicPlans(): Promise<PublicPlan[]> {
      const docs = await MembershipPlan.find({ enabled: true }).sort({ sortOrder: 1, _id: 1 }).limit(50).lean<PlanDoc[]>();
      return docs.map(toPublicPlan);
    },

    async adminPlans(): Promise<AdminPlan[]> {
      const docs = await MembershipPlan.find({}).sort({ sortOrder: 1, _id: 1 }).limit(100).lean<PlanDoc[]>();
      return docs.map(toAdminPlan);
    },

    async adminPlan(id: string): Promise<AdminPlan> {
      if (!mongoose.isValidObjectId(id)) throw new HttpError("not_found", "Plan not found");
      const doc = await MembershipPlan.findById(id).lean<PlanDoc>();
      if (!doc) throw new HttpError("not_found", "Plan not found");
      return toAdminPlan(doc);
    },

    /** Staff-created plans are never demo plans; only the development seed makes those. */
    async createPlan(auth: AuthenticatedSession, input: PlanFields & { key: string }): Promise<AdminPlan> {
      const at = now();
      try {
        return await transaction(async (session) => {
          const [doc] = await MembershipPlan.create([{ ...input, demo: false, version: 0, createdAt: at, updatedAt: at }], { session });
          if (!doc) throw new Error("plan not created");
          await audit({ actorId: auth.userId, actorKind: "user", action: "plan.created", targetType: "plan", targetId: String(doc._id), meta: { key: input.key, priceMinor: input.priceMinor, currency: input.currency, durationMonths: input.durationMonths, enabled: input.enabled } }, at, session);
          return toAdminPlan(doc.toObject() as PlanDoc);
        });
      } catch (err) {
        if (isDuplicateKey(err)) throw new HttpError("validation_failed", "That key is already used", { key: ["slug_taken"] });
        throw err;
      }
    },

    /**
     * Changes a plan. Applications already submitted keep the snapshot they were submitted with; the
     * change shows up only when an application is (re)submitted.
     */
    async updatePlan(auth: AuthenticatedSession, id: string, input: PlanFields & { version: number }): Promise<AdminPlan> {
      if (!mongoose.isValidObjectId(id)) throw new HttpError("not_found", "Plan not found");
      const at = now();
      const { version, ...fields } = input;
      return transaction(async (session) => {
        const before = await MembershipPlan.findById(id, null, { session }).lean<PlanDoc>();
        if (!before) throw new HttpError("not_found", "Plan not found");
        const doc = await MembershipPlan.findOneAndUpdate({ _id: id, version }, { $set: { ...fields, updatedAt: at }, $inc: { version: 1 } }, { session, returnDocument: "after" }).lean<PlanDoc>();
        if (!doc) throw new HttpError("conflict", "Someone else saved this plan; reload to see their changes");
        await audit(
          {
            actorId: auth.userId,
            actorKind: "user",
            action: "plan.updated",
            targetType: "plan",
            targetId: id,
            meta: { key: doc.key, priceBefore: before.priceMinor, priceAfter: doc.priceMinor, durationBefore: before.durationMonths, durationAfter: doc.durationMonths, enabled: doc.enabled },
          },
          at,
          session,
        );
        return toAdminPlan(doc);
      });
    },

    // ---------- The applicant ----------

    async mine(auth: AuthenticatedSession): Promise<MemberApplication | null> {
      const doc = await Application.findOne({ userId: auth.userId }).lean<ApplicationDoc>();
      return doc ? toMember(doc) : null;
    },

    /** Saves the applicant's draft (creating it on first save). Only while it is theirs to edit. */
    async save(auth: AuthenticatedSession, input: SaveApplicationInput): Promise<MemberApplication> {
      // A paid application keeps the plan it was paid for.
      const existing = input.version === -1 ? null : await Application.findOne({ userId: auth.userId }, { payment: 1, planId: 1 }).lean<Pick<ApplicationDoc, "payment" | "planId">>();
      const lockedPlan = existing?.payment ? String(existing.planId) : null;
      if (lockedPlan && input.planId !== lockedPlan) throw new HttpError("validation_failed", "The plan you paid for can't be changed", { planId: ["plan_locked"] });
      if (!lockedPlan && input.planId && !(await enabledPlan(input.planId))) {
        throw new HttpError("validation_failed", "Choose one of the plans offered", { planId: ["plan_unavailable"] });
      }
      if (input.answers.photoId && !(await photos.ownPhoto(auth.userId, input.answers.photoId))) {
        throw new HttpError("validation_failed", "Upload your photo again", { "answers.photoId": ["photo"] });
      }
      if (input.answers.studentProofId && !(await photos.ownPhoto(auth.userId, input.answers.studentProofId))) {
        throw new HttpError("validation_failed", "Upload your document again", { "answers.studentProofId": ["student_proof"] });
      }
      const at = now();
      const set = {
        planId: input.planId || null,
        "answers.fullName": input.answers.fullName,
        "answers.fullNameEn": input.answers.fullNameEn,
        "answers.phone": input.answers.phone,
        "answers.city": input.answers.city,
        "answers.specialization": input.answers.specialization,
        "answers.photoId": input.answers.photoId || null,
        "answers.birthDate": input.answers.birthDate,
        "answers.studentProofId": input.answers.studentProofId || null,
        "answers.memberSince": input.answers.memberSince,
        updatedAt: at,
      };
      if (input.version === -1) {
        try {
          const [doc] = await Application.create([{ userId: auth.userId, email: auth.email, status: "draft", ...{ planId: set.planId }, answers: { ...input.answers, photoId: input.answers.photoId || null, studentProofId: input.answers.studentProofId || null }, version: 0, createdAt: at, updatedAt: at }]);
          if (!doc) throw new Error("application not created");
          return await toMember(doc.toObject() as ApplicationDoc);
        } catch (err) {
          if (isDuplicateKey(err)) throw new HttpError("conflict", STALE);
          throw err;
        }
      }
      const doc = await Application.findOneAndUpdate(
        { userId: auth.userId, version: input.version, status: { $in: EDITABLE_STATES } },
        { $set: set, $inc: { version: 1 } },
        { returnDocument: "after" },
      ).lean<ApplicationDoc>();
      if (!doc) {
        const current = await Application.findOne({ userId: auth.userId }, { status: 1 }).lean();
        if (!current) throw new HttpError("not_found", "Application not found");
        if (!EDITABLE_STATES.includes(current.status)) throw new HttpError("conflict", "This application is with the Society's team and can't be changed now");
        throw new HttpError("conflict", STALE);
      }
      return toMember(doc);
    },

    /**
     * Sends corrections to an application already paid. A first submission goes through payment.
     */
    async submit(auth: AuthenticatedSession, version: number): Promise<MemberApplication> {
      const { doc, answers, snapshot } = await prepare(auth.userId);
      if (!doc.payment) throw new HttpError("conflict", "Pay the fee to send your application", { payment: ["payment_required"] });
      const resubmitted = doc.status === "needs_changes";
      const updated = await transition({
        id: String(doc._id),
        owner: auth.userId,
        version,
        from: FROM.submit,
        to: "submitted",
        action: resubmitted ? "resubmitted" : "submitted",
        actor: { id: auth.userId, kind: "member" },
        set: { planSnapshot: snapshot, submittedAt: now(), staffMessage: null, "answers.phone": phoneSchema.parse(answers.phone) },
        submitted: { answers: { ...answers, phone: phoneSchema.parse(answers.phone) }, plan: snapshot },
        email: (u) => ({ template: "application_received", vars: { name: u.name, link: memberLink(u.locale), resubmitted } }),
      });
      return toMember(updated);
    },

    /**
     * DEVELOPMENT ONLY: stands in for a confirmed Tap payment, which records the application for
     * review. Real payments replace this in Stage 4, through a verified provider event.
     */
    async simulatePayment(auth: AuthenticatedSession, version: number): Promise<MemberApplication> {
      if (!simulatedPayments) throw new HttpError("not_found", "Resource not found");
      const current = await Application.findOne({ userId: auth.userId }).lean<ApplicationDoc>();
      if (!current) throw new HttpError("not_found", "Application not found");

      // Approved in a later year than it was paid: this payment covers the new year and activates.
      if (current.status === "approved" && !current.activatedAt && paidForEndedYear(current) && current.planSnapshot) {
        const next = { ...current, paymentAttempt: (current.paymentAttempt ?? 0) + 1 };
        const { payment, record } = newPayment(next, current.planSnapshot);
        const updated = await transition({
          id: String(current._id), owner: auth.userId, version, from: ["approved"], to: "approved", action: "paid",
          actor: { id: auth.userId, kind: "member" },
          set: { payment, paymentAttempt: next.paymentAttempt, activatedAt: now() },
          during: async (doc, session, at) => { await record(session); await activate(doc, session, at); },
          email: (u) => ({ template: "membership_active", vars: { name: u.name, link: `${publicOrigin}/${u.locale}/member/membership` } }),
        });
        return toMember(updated);
      }
      if (current.payment) throw new HttpError("conflict", "This application is already paid");

      const { doc, answers, snapshot } = await prepare(auth.userId);
      const { payment, record } = newPayment(doc, snapshot);
      const phone = phoneSchema.parse(answers.phone);
      const updated = await transition({
        id: String(doc._id), owner: auth.userId, version, from: ["draft"], to: "submitted", action: "submitted",
        actor: { id: auth.userId, kind: "member" },
        set: { planSnapshot: snapshot, submittedAt: now(), staffMessage: null, "answers.phone": phone, payment },
        submitted: { answers: { ...answers, phone }, plan: snapshot },
        during: async (saved, session, at) => {
          await record(session);
          await ApplicationEvent.create([{ applicationId: saved._id, action: "paid", from: "draft", to: "draft", actorId: auth.userId, actorKind: "member", message: null, at }], { session });
        },
        email: (u) => ({ template: "application_received", vars: { name: u.name, link: memberLink(u.locale), resubmitted: false, amount: formatPrice(payment.amountMinor, payment.currency, u.locale) } }),
      });
      return toMember(updated);
    },

    /**
     * Reopens a rejected application as a draft once the waiting period has passed. Answers stay for
     * the applicant to update; the earlier decision and submissions remain in the history.
     */
    async reapply(auth: AuthenticatedSession, version: number): Promise<MemberApplication> {
      const doc = await Application.findOne({ userId: auth.userId }).lean<ApplicationDoc>();
      if (!doc) throw new HttpError("not_found", "Application not found");
      if (doc.status === "rejected" && (!doc.decidedAt || now() < reapplyDate(doc.decidedAt))) {
        throw new HttpError("conflict", "You can apply again once the waiting period has passed");
      }
      const updated = await transition({
        id: String(doc._id),
        owner: auth.userId,
        version,
        from: ["rejected"],
        to: "draft",
        action: "reapplied",
        actor: { id: auth.userId, kind: "member" },
        // No refund on rejection: this new attempt pays its own fee.
        set: { planSnapshot: null, submittedAt: null, decidedAt: null, decidedBy: null, staffMessage: null, payment: null, paymentAttempt: (doc.paymentAttempt ?? 0) + 1 },
      });
      return toMember(updated);
    },

    // ---------- Staff review (administrators) ----------

    async adminList(q: ApplicationListQuery): Promise<AdminApplicationList> {
      const filter: Record<string, unknown> = {};
      if (q.status !== "all") filter["status"] = q.status;
      if (q.plan) filter["planId"] = new mongoose.Types.ObjectId(q.plan);
      if (q.q) {
        const re = new RegExp(escapeRegex(q.q), "i");
        filter["$or"] = [{ "answers.fullName": re }, { "answers.fullNameEn": re }, { email: re }, { "answers.city": re }];
      }
      const [total, docs, grouped] = await Promise.all([
        Application.countDocuments(filter),
        Application.find(filter)
          // The review queue reads oldest submission first; other views show the latest activity first.
          .sort(q.status === "submitted" ? { submittedAt: 1, _id: 1 } : { updatedAt: -1, _id: -1 })
          .skip((q.page - 1) * APPLICATION_PAGE_SIZE)
          .limit(APPLICATION_PAGE_SIZE)
          .lean<ApplicationDoc[]>(),
        Application.aggregate<{ _id: ApplicationState; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
      ]);
      const planIds = [...new Set(docs.filter((d) => !d.planSnapshot && d.planId).map((d) => String(d.planId)))];
      const plans = new Map((await MembershipPlan.find({ _id: { $in: planIds } }).lean<PlanDoc[]>()).map((p) => [String(p._id), p]));
      const counts = Object.fromEntries(APPLICATION_STATES.map((s) => [s, grouped.find((g) => g._id === s)?.n ?? 0])) as Record<ApplicationState, number>;
      return {
        items: docs.map((d) => {
          const plan = d.planSnapshot ?? (d.planId ? plans.get(String(d.planId)) : undefined);
          return {
            id: String(d._id),
            status: d.status,
            fullName: d.answers.fullName,
            email: d.email,
            city: d.answers.city,
            planName: plan ? { ar: plan.name.ar, en: plan.name.en } : null,
            planDemo: plan?.demo ?? false,
            submittedAt: d.submittedAt?.toISOString() ?? null,
            updatedAt: d.updatedAt.toISOString(),
          };
        }),
        page: q.page,
        pages: Math.max(1, Math.ceil(total / APPLICATION_PAGE_SIZE)),
        total,
        counts,
      };
    },

    async adminGet(id: string): Promise<AdminApplication> {
      if (!mongoose.isValidObjectId(id)) throw new HttpError("not_found", "Application not found");
      const doc = await Application.findById(id).lean<ApplicationDoc>();
      if (!doc) throw new HttpError("not_found", "Application not found");
      const [events, user, current] = await Promise.all([
        history(doc._id),
        User.findById(doc.userId, { email: 1, name: 1 }).lean(),
        doc.planId ? MembershipPlan.findById(doc.planId).lean<PlanDoc>() : Promise.resolve(null),
      ]);
      const actorIds = [...new Set(events.flatMap((e) => (e.actorId ? [String(e.actorId)] : [])))];
      const emails = new Map((await User.find({ _id: { $in: actorIds } }, { email: 1 }).lean()).map((u) => [String(u._id), u.email]));
      return {
        id: String(doc._id),
        status: doc.status,
        version: doc.version,
        planId: doc.planId ? String(doc.planId) : "",
        plan: doc.planSnapshot ? { ...doc.planSnapshot, rules: rulesOf(doc.planSnapshot) } : null,
        currentPlan: current ? toPublicPlan(current) : null,
        answers: answersOf(doc),
        payment: paymentOf(doc),
        canPay: doc.status === "approved" && !doc.activatedAt && paidForEndedYear(doc),
        donation: doc.donation ? { amountMinor: doc.donation.amountMinor, receivedOn: doc.donation.receivedOn, reference: doc.donation.reference, recordedAt: doc.donation.recordedAt.toISOString() } : null,
        photo: await photoOf(doc),
        studentProof: await proofOf(doc),
        staffMessage: doc.staffMessage,
        submittedAt: doc.submittedAt?.toISOString() ?? null,
        decidedAt: doc.decidedAt?.toISOString() ?? null,
        email: user?.email ?? doc.email,
        accountName: user?.name ?? "",
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
        history: events.map((e) => ({
          at: e.at.toISOString(),
          action: e.action,
          from: e.from,
          to: e.to,
          message: e.message,
          actorKind: e.actorKind,
          actorEmail: e.actorId ? emails.get(String(e.actorId)) ?? null : null,
        })),
      };
    },

    async requestChanges(auth: AuthenticatedSession, id: string, version: number, message: string): Promise<AdminApplication> {
      await transition({
        id, version, from: FROM.review, to: "needs_changes", action: "changes_requested", actor: staffOnly(auth), message,
        set: { staffMessage: message },
        email: (u) => ({ template: "application_changes", vars: { name: u.name, link: memberLink(u.locale), message } }),
      });
      return this.adminGet(id);
    },

    /**
     * A paid application becomes a membership here, in one transaction. A by-request plan also needs
     * the administrator to confirm the external meeting.
     */
    async approve(auth: AuthenticatedSession, id: string, version: number, meetingConfirmed = false): Promise<AdminApplication> {
      if (!mongoose.isValidObjectId(id)) throw new HttpError("not_found", "Application not found");
      const pending = await Application.findById(id, { version: 1, planSnapshot: 1, payment: 1, donation: 1 }).lean<Pick<ApplicationDoc, "version" | "planSnapshot" | "payment" | "donation">>();
      // A stale version falls through to the transition's conflict, so this reads the snapshot the admin saw.
      const byRequest = pending?.version === version && pending.planSnapshot ? rulesOf(pending.planSnapshot).byRequest : false;
      if (byRequest && !pending?.donation) throw new HttpError("validation_failed", "Record the donation first", { donation: ["donation_required"] });
      if (byRequest && !meetingConfirmed) throw new HttpError("validation_failed", "Confirm the meeting took place", { meetingConfirmed: ["meeting"] });
      if (pending?.version === version && !pending.payment) throw new HttpError("conflict", "This application hasn't been paid");
      // Paid in an earlier year: approve now, and the member pays the new year's fee to start.
      const newYear = pending ? paidForEndedYear(pending) : false;
      await transition({
        id, version, from: FROM.review, to: "approved", action: "approved", actor: staffOnly(auth),
        ...(byRequest ? { auditMeta: { meetingConfirmed: true } } : {}),
        during: async (doc, session, at) => { if (!newYear) await activate(doc, session, at); },
        set: { decidedAt: now(), decidedBy: auth.userId, staffMessage: null, ...(newYear ? {} : { activatedAt: now() }) },
        email: (u) => ({ template: "application_approved", vars: { name: u.name, link: newYear ? memberLink(u.locale) : `${publicOrigin}/${u.locale}/member/membership`, payNewYear: newYear } }),
      });
      return this.adminGet(id);
    },

    /**
     * Supporting membership: records the donation the Society received by bank transfer (Article 10:
     * unrestricted, at least SAR 100,000, from the member's own account). Required before approval.
     */
    async recordDonation(auth: AuthenticatedSession, id: string, input: RecordDonationInput): Promise<AdminApplication> {
      if (!mongoose.isValidObjectId(id)) throw new HttpError("not_found", "Application not found");
      const at = now();
      await transaction(async (session) => {
        const doc = await Application.findById(id, null, { session }).lean<ApplicationDoc>();
        if (!doc) throw new HttpError("not_found", "Application not found");
        if (doc.version !== input.version) throw new HttpError("conflict", STALE);
        if (doc.status !== "submitted" || !doc.planSnapshot || !rulesOf(doc.planSnapshot).byRequest) throw new HttpError("conflict", "A donation is recorded only for a supporting application under review");
        const updated = await Application.findOneAndUpdate(
          { _id: id, version: input.version, status: "submitted" },
          { $set: { donation: { amountMinor: input.amountMinor, receivedOn: input.receivedOn, reference: input.reference, recordedBy: auth.userId, recordedAt: at }, updatedAt: at }, $inc: { version: 1 } },
          { session },
        );
        if (!updated) throw new HttpError("conflict", STALE);
        await audit({ actorId: auth.userId, actorKind: "user", action: "application.donation_recorded", targetType: "application", targetId: id, meta: { amountMinor: input.amountMinor, receivedOn: input.receivedOn } }, at, session);
      });
      return this.adminGet(id);
    },

    async reject(auth: AuthenticatedSession, id: string, version: number, reason: string): Promise<AdminApplication> {
      await transition({
        id, version, from: FROM.review, to: "rejected", action: "rejected", actor: staffOnly(auth), message: reason,
        set: { decidedAt: now(), decidedBy: auth.userId, staffMessage: reason },
        email: (u) => ({ template: "application_rejected", vars: { name: u.name, link: memberLink(u.locale), reason } }),
      });
      return this.adminGet(id);
    },

    /**
     * The gate Stage 4 checkout must call: only a complete, unpaid draft may pay. The amount comes
     * from the plan snapshot, never from the request.
     */
    async checkoutEligibility(userId: string): Promise<{ applicationId: string; plan: PlanSnapshot }> {
      const doc = await Application.findOne({ userId }).lean<ApplicationDoc>();
      const refused = new HttpError("forbidden", "This application can't be paid now");
      if (doc?.status === "approved" && !doc.activatedAt && paidForEndedYear(doc) && doc.planSnapshot) return { applicationId: String(doc._id), plan: doc.planSnapshot };
      if (doc?.status !== "draft" || doc.payment) throw refused;
      const { snapshot } = await prepare(userId);
      return { applicationId: String(doc._id), plan: snapshot };
    },
  };
}

export type MembershipService = ReturnType<typeof createMembershipService>;
