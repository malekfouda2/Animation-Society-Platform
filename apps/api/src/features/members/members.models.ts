import { Schema } from "mongoose";
import { defineModel } from "../../db/model.js";

const localized = {
  ar: { type: String, required: true, maxlength: 120 },
  en: { type: String, required: true, maxlength: 120 },
};

/** One membership per account: the stable member number and the current entitlement. */
const membershipSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    applicationId: { type: Schema.Types.ObjectId, required: true, ref: "Application" },
    memberNumber: { type: String, required: true, maxlength: 20 },
    /** Copy of the account email for staff search. */
    email: { type: String, required: true, maxlength: 254 },
    /** As approved on the application; the card prints these. */
    name: localized,
    plan: localized,
    planKey: { type: String, required: true, maxlength: 40 },
    photoId: { type: Schema.Types.ObjectId, ref: "MediaAsset", default: null },
    startsAt: { type: Date, required: true },
    /** Exclusive: the membership stops at this instant (midnight in Riyadh after the last day). */
    endsAt: { type: Date, required: true },
    /** Suspension is tracked apart from the dates, so lifting it restores what was there. */
    suspendedAt: { type: Date, default: null },
    suspendReason: { type: String, default: null, maxlength: 500 },
    /** The QR token: looked up by digest, sealed so the same card can be downloaded again. */
    cardTokenHash: { type: String, required: true },
    cardTokenSealed: { type: String, required: true },
    cardVersion: { type: Number, required: true, default: 1 },
    /** Activated by a simulated payment; such memberships are stamped as samples everywhere. */
    test: { type: Boolean, required: true, default: false },
    version: { type: Number, required: true, default: 0 },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "memberships", versionKey: false },
);
membershipSchema.index({ userId: 1 }, { unique: true });
membershipSchema.index({ memberNumber: 1 }, { unique: true });
membershipSchema.index({ cardTokenHash: 1 }, { unique: true });
membershipSchema.index({ endsAt: 1, suspendedAt: 1 });
export const Membership = defineModel("Membership", membershipSchema);

/** Append-only entitlement history. `sourceKey` is unique, so one source can never grant twice. */
const periodSchema = new Schema(
  {
    membershipId: { type: Schema.Types.ObjectId, required: true, ref: "Membership" },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    source: { type: String, required: true, enum: ["extension", "payment"] },
    sourceKey: { type: String, required: true, maxlength: 120 },
    reason: { type: String, default: null, maxlength: 500 },
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    at: { type: Date, required: true },
  },
  { collection: "membershipPeriods", versionKey: false },
);
periodSchema.index({ sourceKey: 1 }, { unique: true });
periodSchema.index({ membershipId: 1, startsAt: 1 });
export const MembershipPeriod = defineModel("MembershipPeriod", periodSchema);

/** Next member number per year. */
const counterSchema = new Schema({ _id: { type: Number, required: true }, seq: { type: Number, required: true, default: 0 } }, { collection: "memberCounters", versionKey: false });
export const MemberCounter = defineModel("MemberCounter", counterSchema);

/** Lets only one worker run a job at a time; an expired lease can be taken over after a crash. */
const leaseSchema = new Schema({ _id: { type: String, required: true }, until: { type: Date, required: true } }, { collection: "workerLeases", versionKey: false });
export const WorkerLease = defineModel("WorkerLease", leaseSchema);
