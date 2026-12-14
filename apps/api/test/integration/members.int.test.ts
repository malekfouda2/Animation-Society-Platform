/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- supertest bodies are untyped; each value is asserted. */
import mongoose from "mongoose";
import { generate } from "otplib";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../src/db/mongo.js";
import { AuditEvent } from "../../src/features/audit/audit.model.js";
import { Session, User } from "../../src/features/auth/auth.models.js";
import sharp from "sharp";
import { createSecretBox, hashPassword } from "../../src/features/auth/secrets.js";
import { Email } from "../../src/features/email/email.model.js";
import { createMailer, localInboxTransport } from "../../src/features/email/email.service.js";
import { Membership, MembershipPeriod } from "../../src/features/members/members.models.js";
import { createMembersService, csvCell } from "../../src/features/members/members.service.js";
import { Application } from "../../src/features/membership/membership.models.js";
import { runJobs } from "../../src/worker.js";
import { ORIGIN, buildApp, connectFresh, testClock, testUri } from "./helpers.js";

const uri = testUri("animation_society_it_members");
const PASSWORD = "correct horse battery";
const DAY = 86_400_000;
type Agent = ReturnType<typeof request.agent>;

const PLAN = { id: "p", key: "participant", name: { ar: "عضوية المشارك", en: "Participant membership" }, summary: { ar: "", en: "" }, eligibility: { ar: "", en: "" }, priceMinor: 40_000, currency: "SAR", durationMonths: 12, rules: {}, demo: false, version: 0 };

describe.skipIf(!uri)("memberships, cards and verification (integration)", () => {
  let db: Database;
  const clock = testClock();
  const app = buildApp(clock);
  const service = createMembersService({
    mailer: createMailer(localInboxTransport, clock.now),
    publicOrigin: ORIGIN,
    box: createSecretBox(Buffer.alloc(32, 9).toString("base64")),
    photos: { memberPhotoBytes: () => Promise.resolve(null) },
    renderCard: () => Promise.resolve(Buffer.from("%PDF")),
    now: clock.now,
  });
  let admin: Agent;
  let editor: Agent;
  let alice: Agent;
  let bob: Agent;
  let id = "";
  const secrets: Record<string, string> = {};

  const post = (agent: Agent, path: string, body: object) => agent.post(`/api/v1${path}`).set("Origin", ORIGIN).send(body);
  const pdfText = async (agent: Agent) => {
    const res = await agent.get("/api/v1/account/membership/card.pdf").buffer(true).parse((r, cb) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => { cb(null, Buffer.concat(parts)); });
    });
    return { status: res.status, text: Buffer.isBuffer(res.body) ? res.body.toString() : "", headers: res.headers };
  };
  const tokenOf = (text: string) => /verify\/([A-Za-z0-9_-]{43})/.exec(text)?.[1] ?? "";
  const version = async () => (await admin.get(`/api/v1/admin/members/${id}`).expect(200)).body.version as number;

  async function account(email: string, role: "admin" | "editor" | "member"): Promise<Agent> {
    await User.create({ email, name: `Synthetic ${role}`, role, locale: "en", passwordHash: await hashPassword(PASSWORD), emailVerifiedAt: clock.now() });
    const agent = request.agent(app);
    await post(agent, "/auth/sign-in", { email, password: PASSWORD }).expect(200);
    if (role !== "member") {
      const enrol = await agent.post("/api/v1/auth/mfa/enroll").set("Origin", ORIGIN).expect(200);
      secrets[email] = enrol.body.secret as string;
      const code = await generate({ secret: enrol.body.secret as string, epoch: Math.floor(clock.now().getTime() / 1000) });
      await post(agent, "/auth/mfa/enroll/confirm", { code }).expect(200);
    }
    return agent;
  }

  const grant = async (email: string) => {
    const user = await User.findOne({ email }).lean();
    if (!user) throw new Error("no user");
    const app = await Application.findOne({ userId: user._id }).lean();
    if (!app) throw new Error("no application");
    return mongoose.connection.transaction((session) => service.activate(session, {
      userId: String(user._id), email, applicationId: String(app._id), name: { ar: "=عضو تجريبي", en: "Synthetic Member" },
      plan: PLAN.name, planKey: PLAN.key, photoId: null, orderId: String(new mongoose.Types.ObjectId()), simulated: true, startsAt: clock.now(), at: clock.now(),
    }));
  };

  async function approved(email: string, status = "approved") {
    const user = await User.findOne({ email }).lean();
    if (!user) throw new Error("no user");
    await Application.collection.insertOne({ userId: user._id, email, status, planSnapshot: PLAN, answers: { fullName: "=عضو تجريبي", fullNameEn: "Synthetic Member", phone: "+966500000000", city: "Riyadh", specialization: "2d", photoId: null }, version: 1, createdAt: clock.now(), updatedAt: clock.now() });
  }

  beforeAll(async () => {
    db = await connectFresh(uri ?? "");
    admin = await account("admin@example.test", "admin");
    editor = await account("editor@example.test", "editor");
    alice = await account("alice@example.test", "member");
    bob = await account("bob@example.test", "member");
    await approved("alice@example.test");
    await approved("bob@example.test", "submitted");
  });
  afterAll(async () => { await db.disconnect(); });

  it("activates one membership from one payment, with a stable number", async () => {
    const { memberNumber } = await grant("alice@example.test");
    expect(memberNumber).toMatch(/^AS-\d{4}-00001$/);
    await expect(grant("alice@example.test")).rejects.toMatchObject({ code: 11000 });
    expect(await Membership.countDocuments()).toBe(1);
    expect(await MembershipPeriod.countDocuments()).toBe(1);
    id = String((await Membership.findOne().lean())?._id);
  });

  it("shows members only their own record and card", async () => {
    await request(app).get("/api/v1/account/membership").expect(401);
    await editor.get("/api/v1/account/membership").expect(403);
    const mine = await alice.get("/api/v1/account/membership").expect(200).expect("Cache-Control", "no-store");
    expect(mine.body.membership).toMatchObject({ status: "active", canDownload: true, test: true });
    expect((await bob.get("/api/v1/account/membership").expect(200)).body.membership).toBeNull();
    expect((await pdfText(bob)).status).toBe(404);
    const card = await pdfText(alice);
    expect(card.status).toBe(200);
    expect(card.headers["content-type"]).toContain("application/pdf");
    expect(card.headers["cache-control"]).toBe("no-store");
  });

  it("verifies publicly with the approved fields only", async () => {
    const token = tokenOf((await pdfText(alice)).text);
    const res = await request(app).get(`/api/v1/verify/${token}`).expect(200).expect("Cache-Control", "no-store");
    expect(Object.keys(res.body).sort()).toEqual(["endsOn", "memberNumber", "name", "plan", "status", "test"]);
    expect(JSON.stringify(res.body)).not.toContain("alice@");
    expect(JSON.stringify(res.body)).not.toContain("+966");
    await request(app).get(`/api/v1/verify/${"x".repeat(43)}`).expect(404);
    await request(app).get("/api/v1/verify/short").expect(404);
  });

  it("keeps member records away from editors, members and visitors", async () => {
    for (const agent of [editor, alice]) {
      await agent.get("/api/v1/admin/members").expect(403);
      await agent.get(`/api/v1/admin/members/${id}`).expect(403);
      await agent.get("/api/v1/admin/members/export.csv").expect(403);
      await post(agent, `/admin/members/${id}/suspend`, { version: 0, reason: "x" }).expect(403);
    }
    await request(app).get("/api/v1/admin/members").expect(401);
    await admin.post(`/api/v1/admin/members/${id}/suspend`).send({ version: 0, reason: "No origin" }).expect(403);
  });

  it("suspends and reinstates with a reason; one of two concurrent actions wins", async () => {
    const token = tokenOf((await pdfText(alice)).text);
    await post(admin, `/admin/members/${id}/suspend`, { version: 0, reason: "" }).expect(400);
    const v = await version();
    const results = await Promise.all([1, 2, 3].map(() => post(admin, `/admin/members/${id}/suspend`, { version: v, reason: "Under investigation" })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await request(app).get(`/api/v1/verify/${token}`).expect(200)).body.status).toBe("suspended");
    expect((await pdfText(alice)).status).toBe(403);
    await post(admin, `/admin/members/${id}/reinstate`, { version: await version(), reason: "Resolved" }).expect(200);
    expect((await request(app).get(`/api/v1/verify/${token}`).expect(200)).body.status).toBe("active");
    const detail = await admin.get(`/api/v1/admin/members/${id}`).expect(200);
    expect(detail.body.history.slice(0, 2).map((e: { action: string }) => e.action)).toEqual(["reinstated", "suspended"]);
    expect(detail.body.history[1].actorEmail).toBe("admin@example.test");
  });

  it("reports expiry at request time, and extends with a recorded period", async () => {
    const token = tokenOf((await pdfText(alice)).text);
    const before = await Membership.findById(id).lean();
    await Membership.updateOne({ _id: id }, { $set: { endsAt: new Date(clock.now().getTime() - 1000) } });
    expect((await request(app).get(`/api/v1/verify/${token}`).expect(200)).body.status).toBe("expired");
    expect((await pdfText(alice)).status).toBe(403);

    const past = new Date(clock.now().getTime() - 2 * DAY).toISOString().slice(0, 10);
    const refused = await post(admin, `/admin/members/${id}/extend`, { version: await version(), until: past, reason: "Too early" }).expect(400);
    expect(refused.body.error.fields).toEqual({ until: ["extend_after"] });
    await post(admin, `/admin/members/${id}/extend`, { version: await version(), until: "", reason: "x" }).expect(400);

    const until = new Date(clock.now().getTime() + 40 * DAY).toISOString().slice(0, 10);
    const done = await post(admin, `/admin/members/${id}/extend`, { version: await version(), until, reason: "Board decision" }).expect(200);
    expect(done.body).toMatchObject({ status: "active", endsOn: until });
    expect(done.body.periods.at(-1)).toMatchObject({ source: "extension", reason: "Board decision", endsOn: until });
    expect(before).toBeTruthy();
  });

  it("revokes the old QR when a card is reissued", async () => {
    const oldToken = tokenOf((await pdfText(alice)).text);
    await post(admin, `/admin/members/${id}/reissue`, { version: await version(), reason: "Lost card" }).expect(200);
    await request(app).get(`/api/v1/verify/${oldToken}`).expect(404);
    const newToken = tokenOf((await pdfText(alice)).text);
    expect(newToken).not.toBe(oldToken);
    await request(app).get(`/api/v1/verify/${newToken}`).expect(200);
    const stored = await Membership.findById(id).lean();
    expect(stored?.cardTokenSealed).not.toContain(newToken);
    expect(stored?.cardTokenHash).not.toBe(newToken);
  });

  it("filters, counts and exports safely", async () => {
    const list = await admin.get("/api/v1/admin/members?status=active&q=as-").expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.counts).toMatchObject({ all: 1, active: 1, suspended: 0 });
    expect((await admin.get("/api/v1/admin/members?status=suspended").expect(200)).body.total).toBe(0);
    expect((await admin.get("/api/v1/admin/members?q=.*").expect(200)).body.total).toBe(0);
    await admin.get("/api/v1/admin/members?status=bogus").expect(400);

    const csv = await admin.get("/api/v1/admin/members/export.csv").expect(200).expect("Content-Disposition", /attachment/);
    expect(csv.text.startsWith("\uFEFF")).toBe(true);
    expect(csv.text).toContain("\"'=عضو تجريبي\"");
    expect(csv.text).not.toContain("+966");
    expect(await AuditEvent.countDocuments({ action: "membership.exported" })).toBe(1);
    expect(csvCell("@cmd")).toBe('"\'@cmd"');
    expect(csvCell('a"b')).toBe('"a""b"');
  });

  it("sends each expiry reminder once and survives a repeat run", async () => {
    const end = new Date(clock.now().getTime() + 13.5 * DAY);
    await Membership.updateOne({ _id: id }, { $set: { endsAt: end } });
    expect((await runJobs(service)).reminders).toBe(1);
    expect((await runJobs(service)).reminders).toBe(0);
    const emails = await Email.find({ template: "membership_expiry" }).lean();
    expect(emails).toHaveLength(1);
    expect(emails[0]?.status).toBe("delivered");

    // Closer to the end: the next threshold fires once.
    await Membership.updateOne({ _id: id }, { $set: { endsAt: new Date(clock.now().getTime() + 2.5 * DAY) } });
    expect((await runJobs(service)).reminders).toBe(1);
    expect((await runJobs(service)).reminders).toBe(0);

    // Suspended members get no reminders.
    await Membership.updateOne({ _id: id }, { $set: { endsAt: new Date(clock.now().getTime() + 29 * DAY), suspendedAt: clock.now() } });
    expect((await runJobs(service)).reminders).toBe(0);
    await Membership.updateOne({ _id: id }, { $set: { suspendedAt: null } });
  });

  it("asks administrators to re-confirm before exports and changes", async () => {
    const admin2 = await account("admin2@example.test", "admin");
    const user = await User.findOne({ email: "admin2@example.test" }).lean();
    if (!user) throw new Error("no admin");
    await Session.updateMany({ userId: user._id }, { $set: { reauthAt: new Date(Date.now() - 11 * 60_000) } });
    const refused = await admin2.get("/api/v1/admin/members/export.csv").expect(403);
    expect(refused.body.error.fields).toEqual({ reauth: ["reauth_required"] });
    await post(admin2, `/admin/members/${id}/reissue`, { version: await version(), reason: "x" }).expect(403);
    await post(admin2, "/auth/reauth", { code: "000000" }).expect(400);
    // The authenticator refuses a code twice in one step, so wait for the next one.
    clock.advance(31_000);
    const code = await generate({ secret: secrets["admin2@example.test"] ?? "", epoch: Math.floor(clock.now().getTime() / 1000) });
    await post(admin2, "/auth/reauth", { code }).expect(200);
    await admin2.get("/api/v1/admin/members/export.csv").expect(200);
  });

  it("corrects card details with a reason, reissuing the card", async () => {
    const oldToken = tokenOf((await pdfText(alice)).text);
    const bad = await post(admin, `/admin/members/${id}/details`, { version: await version(), name: { ar: "Latin", en: "Synthetic Member" }, photoId: "", reason: "Typo" }).expect(400);
    expect(Object.keys(bad.body.error.fields)).toEqual(["name.ar"]);
    await post(admin, `/admin/members/${id}/details`, { version: await version(), name: { ar: "عضو مصحح", en: "Corrected Member" }, photoId: "", reason: "" }).expect(400);

    // A photo another member uploaded can't be put on this card.
    const img = await sharp({ create: { width: 300, height: 400, channels: 3, background: { r: 20, g: 90, b: 160 } } }).jpeg().toBuffer();
    const bobs = await bob.post("/api/v1/account/photo").set("Origin", ORIGIN).set("Content-Type", "image/jpeg").send(img).expect(201);
    const stolen = await post(admin, `/admin/members/${id}/details`, { version: await version(), name: { ar: "عضو مصحح", en: "Corrected Member" }, photoId: bobs.body.id, reason: "Photo" }).expect(400);
    expect(stolen.body.error.fields).toEqual({ photoId: ["photo"] });
    await editor.post(`/api/v1/admin/members/${id}/photo`).set("Origin", ORIGIN).set("Content-Type", "image/jpeg").send(img).expect(403);
    const fresh = await admin.post(`/api/v1/admin/members/${id}/photo`).set("Origin", ORIGIN).set("Content-Type", "image/jpeg").send(img).expect(201);

    const done = await post(admin, `/admin/members/${id}/details`, { version: await version(), name: { ar: "عضو مصحح", en: "Corrected Member" }, photoId: fresh.body.id, reason: "Spelling and photo" }).expect(200);
    expect(done.body).toMatchObject({ name: { ar: "عضو مصحح", en: "Corrected Member" }, photo: { id: fresh.body.id } });
    expect(done.body.history[0]).toMatchObject({ action: "details_changed", reason: "Spelling and photo" });
    await request(app).get(`/api/v1/verify/${oldToken}`).expect(404);
    const newToken = tokenOf((await pdfText(alice)).text);
    expect((await request(app).get(`/api/v1/verify/${newToken}`).expect(200)).body.name.en).toBe("Corrected Member");
  });

  it("shows administrators failed emails without their text, and retries them", async () => {
    const failed = await Email.create({ to: "alice@example.test", locale: "en", template: "verify_email", subject: "Confirm", text: "secret link token=abc", mode: "mock", status: "failed", attempts: 5, lastError: "provider down" });
    await editor.get("/api/v1/admin/emails").expect(403);
    await alice.get("/api/v1/admin/emails").expect(403);
    const list = await admin.get("/api/v1/admin/emails?status=failed").expect(200).expect("Cache-Control", "no-store");
    expect(list.body.items.map((i: { id: string }) => i.id)).toContain(String(failed._id));
    expect(JSON.stringify(list.body)).not.toContain("secret link");
    await post(admin, `/admin/emails/${String(failed._id)}/retry`, {}).expect(200);
    expect((await Email.findById(failed._id).lean())?.status).toBe("pending");
    await post(admin, `/admin/emails/${String(failed._id)}/retry`, {}).expect(409);
    expect(await AuditEvent.countDocuments({ action: "email.retried" })).toBe(1);
  });

  it("lets one worker run at a time and recovers an abandoned lease", async () => {
    expect(await service.acquireLease("test-lease", 60_000)).toBe(true);
    expect(await service.acquireLease("test-lease", 60_000)).toBe(false);
    clock.advance(61_000);
    expect(await service.acquireLease("test-lease", 60_000)).toBe(true);
    await service.releaseLease("test-lease");
    expect(await service.acquireLease("test-lease", 60_000)).toBe(true);
  });

  it("retries stuck emails, then gives up", async () => {
    const stuck = await Email.create({ to: "alice@example.test", locale: "en", template: "verify_email", subject: "s", text: "t", mode: "mock", attempts: 1 });
    await Email.collection.updateOne({ _id: stuck._id }, { $set: { createdAt: new Date(clock.now().getTime() - 10 * 60_000) } });
    expect((await service.retryEmails()).retried).toBe(1);
    expect((await Email.findById(stuck._id).lean())?.status).toBe("delivered");
    const dead = await Email.create({ to: "alice@example.test", locale: "en", template: "verify_email", subject: "s", text: "t", mode: "mock", attempts: 5 });
    expect((await service.retryEmails()).failed).toBe(1);
    expect((await Email.findById(dead._id).lean())?.status).toBe("failed");
  });
});
