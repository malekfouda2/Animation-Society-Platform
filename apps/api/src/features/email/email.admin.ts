import { EMAIL_PAGE_SIZE, emailListQuerySchema, type AdminEmailList } from "@as/contracts";
import mongoose from "mongoose";
import { Router, type Request } from "express";
import { HttpError } from "../../http/errors.js";
import { audit } from "../audit/audit.model.js";
import { requireRole, requireSameOrigin } from "../auth/auth.middleware.js";
import { Email } from "./email.model.js";

/**
 * Email delivery for administrators: the emails the worker couldn't deliver, and those still
 * waiting. Bodies are never shown (they can hold sign-in links), only who, what and why.
 */
export function adminEmailRouter({ publicOrigin, now = () => new Date() }: { publicOrigin: string; now?: () => Date }): Router {
  const router = Router();
  router.use("/admin/emails", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  }, requireSameOrigin(publicOrigin), requireRole("admin"));

  router.get("/admin/emails", async (req, res) => {
    const q = emailListQuerySchema.parse(req.query);
    const [total, docs, failed, pending] = await Promise.all([
      Email.countDocuments({ status: q.status }),
      Email.find({ status: q.status }, { to: 1, locale: 1, template: 1, subject: 1, attempts: 1, lastError: 1, createdAt: 1 })
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * EMAIL_PAGE_SIZE)
        .limit(EMAIL_PAGE_SIZE)
        .lean(),
      Email.countDocuments({ status: "failed" }),
      Email.countDocuments({ status: "pending" }),
    ]);
    const body: AdminEmailList = {
      items: docs.map((e) => ({ id: String(e._id), to: e.to, locale: e.locale, template: e.template, subject: e.subject, attempts: e.attempts, lastError: e.lastError ?? null, createdAt: e.createdAt.toISOString() })),
      page: q.page,
      pages: Math.max(1, Math.ceil(total / EMAIL_PAGE_SIZE)),
      total,
      counts: { failed, pending },
    };
    res.json(body);
  });

  /** Puts a failed email back in the queue; the worker's next pass delivers it. */
  router.post("/admin/emails/:id/retry", async (req: Request, res) => {
    const id = typeof req.params["id"] === "string" ? req.params["id"] : "";
    if (!mongoose.isValidObjectId(id)) throw new HttpError("not_found", "Email not found");
    const updated = await Email.findOneAndUpdate({ _id: id, status: "failed" }, { $set: { status: "pending", attempts: 0, lastError: null } }, { returnDocument: "after" }).lean();
    if (!updated) throw new HttpError("conflict", "Only a failed email can be retried");
    await audit({ actorId: req.auth?.userId ?? null, actorKind: "user", action: "email.retried", targetType: "email", targetId: id, meta: { template: updated.template } }, now());
    res.json({ status: "pending" });
  });
  return router;
}
