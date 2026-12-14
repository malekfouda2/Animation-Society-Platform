import { MEDIA_MAX_BYTES, MEDIA_TYPES, cardTokenSchema, extendMemberSchema, memberActionSchema, memberDetailsSchema, memberListQuerySchema } from "@as/contracts";
import express, { Router, type Request } from "express";
import { HttpError } from "../../http/errors.js";
import { createRateLimiter } from "../../http/rate-limit.js";
import { requireRecentAuth, requireRole, requireSameOrigin } from "../auth/auth.middleware.js";
import type { MediaService } from "../media/media.service.js";
import type { MembersService } from "./members.service.js";

export interface MembersDeps {
  service: MembersService;
  /** Stores photos an administrator uploads to correct a card. */
  media: MediaService;
  publicOrigin: string;
  /** Test hook: raises the public verification limit. */
  verifyLimit?: number;
}

function authOf(req: Request) {
  if (!req.auth) throw new HttpError("unauthenticated", "Sign in to continue");
  return req.auth;
}

const param = (req: Request, name: string) => {
  const v = req.params[name];
  return typeof v === "string" ? v : "";
};

/** The member's own record and card. Every query uses the signed-in account, never a supplied ID. */
export function accountMembershipRouter({ service, publicOrigin }: MembersDeps): Router {
  const router = Router();
  const allowCard = createRateLimiter(20, 60 * 60_000);
  router.use("/account/membership", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  }, requireSameOrigin(publicOrigin), requireRole("member"));

  router.get("/account/membership", async (req, res) => {
    const { userId } = authOf(req);
    res.json({ membership: await service.mine(userId), payments: await service.payments(userId) });
  });
  router.get("/account/membership/card.pdf", async (req, res) => {
    const auth = authOf(req);
    if (!allowCard(auth.userId)) throw new HttpError("rate_limited", "Too many downloads; try again later");
    const { pdf, filename } = await service.card(auth.userId);
    res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"`, "X-Content-Type-Options": "nosniff" });
    res.send(pdf);
  });
  return router;
}

/** Public QR verification: approved minimal fields only, rate-limited, never cached. */
export function publicVerifyRouter({ service, verifyLimit = 30 }: MembersDeps): Router {
  const router = Router();
  const allow = createRateLimiter(verifyLimit, 60_000);
  router.get("/verify/:token", async (req, res) => {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" });
    if (!allow(req.ip ?? "unknown")) throw new HttpError("rate_limited", "Too many checks; try again in a minute");
    const token = cardTokenSchema.safeParse(param(req, "token"));
    if (!token.success) throw new HttpError("not_found", "This card could not be verified");
    res.json(await service.verify(token.data));
  });
  return router;
}

/**
 * Member records: administrators only, with the second factor. Exports and every change also need
 * the password-free re-confirmation (an authenticator code) from the last 10 minutes.
 */
export function adminMembersRouter({ service, media, publicOrigin }: MembersDeps): Router {
  const router = Router();
  const recent = requireRecentAuth();
  router.use("/admin/members", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  }, requireSameOrigin(publicOrigin), requireRole("admin"));

  router.get("/admin/members", async (req, res) => {
    res.json(await service.adminList(memberListQuerySchema.parse(req.query)));
  });
  router.get("/admin/members/export.csv", recent, async (req, res) => {
    const csv = await service.exportCsv(authOf(req), memberListQuerySchema.parse(req.query));
    res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="animation-society-members.csv"', "X-Content-Type-Options": "nosniff" });
    res.send(csv);
  });
  router.get("/admin/members/:id", async (req, res) => {
    res.json(await service.adminGet(param(req, "id")));
  });
  router.post("/admin/members/:id/suspend", recent, async (req, res) => {
    const { version, reason } = memberActionSchema.parse(req.body);
    res.json(await service.suspend(authOf(req), param(req, "id"), version, reason));
  });
  router.post("/admin/members/:id/reinstate", recent, async (req, res) => {
    const { version, reason } = memberActionSchema.parse(req.body);
    res.json(await service.reinstate(authOf(req), param(req, "id"), version, reason));
  });
  router.post("/admin/members/:id/extend", recent, async (req, res) => {
    const { version, until, reason } = extendMemberSchema.parse(req.body);
    res.json(await service.extend(authOf(req), param(req, "id"), version, until, reason));
  });
  router.post("/admin/members/:id/reissue", recent, async (req, res) => {
    const { version, reason } = memberActionSchema.parse(req.body);
    res.json(await service.reissue(authOf(req), param(req, "id"), version, reason));
  });
  router.post("/admin/members/:id/details", recent, async (req, res) => {
    res.json(await service.updateDetails(authOf(req), param(req, "id"), memberDetailsSchema.parse(req.body)));
  });
  /** A replacement card photo: private, re-encoded, metadata stripped. Applied by /details. */
  router.post("/admin/members/:id/photo", recent, express.raw({ type: [...MEDIA_TYPES], limit: MEDIA_MAX_BYTES }), async (req, res) => {
    if (!Buffer.isBuffer(req.body)) throw new HttpError("validation_failed", "Upload a PNG, JPEG or WebP image", { file: ["media_type"] });
    res.status(201).json(await media.upload(authOf(req), req.body, req.get("content-type") ?? "", "member_photo"));
  });
  return router;
}
