import { CURRENCIES } from "@as/contracts";
import { Schema } from "mongoose";
import { defineModel } from "../../db/model.js";

/**
 * A payment for an application. The amount always comes from the server's plan snapshot. Orders are
 * kept whatever the review decides: fees aren't refunded on rejection (Malek, 23 Nov 2026).
 * `simulated` orders come from the development-only button and never involve real money.
 */
const paymentOrderSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    applicationId: { type: Schema.Types.ObjectId, required: true, ref: "Application" },
    /** Starts at 0; reapplying after a rejection is a new attempt with a new fee. */
    attempt: { type: Number, required: true, min: 0 },
    planKey: { type: String, required: true, maxlength: 40 },
    amountMinor: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, enum: CURRENCIES },
    months: { type: Number, required: true, min: 1, max: 12 },
    status: { type: String, required: true, enum: ["created", "pending", "succeeded", "failed", "canceled"] },
    provider: { type: String, required: true, enum: ["simulated", "tap"] },
    simulated: { type: Boolean, required: true },
    /** When the applicant accepted that the fee isn't refunded if the application is rejected. */
    noRefundAcceptedAt: { type: Date, required: true },
    paidAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "paymentOrders", versionKey: false },
);
// One paid order per application attempt: a retried request can't charge twice.
paymentOrderSchema.index({ applicationId: 1, attempt: 1 }, { unique: true });
paymentOrderSchema.index({ userId: 1, createdAt: -1 });
export const PaymentOrder = defineModel("PaymentOrder", paymentOrderSchema);
