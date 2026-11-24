import { describe, expect, it } from "vitest";
import { daysLeft, endOfRiyadhDay, formatMemberNumber, lastDay, membershipStatus, reminderThreshold, riyadhDate, verificationSchema } from "../src/members.js";

describe("membership dates and status", () => {
  it("formats the permanent member number", () => {
    expect(formatMemberNumber(2026, 1)).toBe("AS-2026-00001");
    expect(formatMemberNumber(2027, 12345)).toBe("AS-2027-12345");
  });

  it("ends a membership at midnight in Riyadh after its last day", () => {
    const end = endOfRiyadhDay("2026-12-31");
    expect(end.toISOString()).toBe("2026-12-31T21:00:00.000Z");
    expect(lastDay(end)).toBe("2026-12-31");
    expect(membershipStatus({ endsAt: end }, new Date("2026-12-31T20:59:59Z"))).toBe("active");
    expect(membershipStatus({ endsAt: end }, end)).toBe("expired");
    expect(riyadhDate(new Date("2026-12-31T21:00:00Z"))).toBe("2027-01-01");
  });

  it("lets suspension win over valid dates", () => {
    expect(membershipStatus({ endsAt: new Date("2030-01-01"), suspendedAt: new Date("2026-01-01") }, new Date("2026-06-01"))).toBe("suspended");
  });

  it("counts days left and picks the tightest reminder", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    expect(daysLeft(new Date("2026-12-01T01:00:00Z"), now)).toBe(1);
    expect(daysLeft(new Date("2026-11-30T00:00:00Z"), now)).toBe(0);
    expect([31, 30, 15, 14, 4, 3, 1, 0].map(reminderThreshold)).toEqual([null, 30, 30, 14, 14, 3, 3, null]);
  });

  it("refuses extra fields in public verification", () => {
    const base = { name: { ar: "ا", en: "A" }, memberNumber: "AS-2026-00001", plan: { ar: "ا", en: "A" }, status: "active", endsOn: "2026-12-31", test: false };
    expect(verificationSchema.safeParse(base).success).toBe(true);
    expect(verificationSchema.safeParse({ ...base, email: "x@example.test" }).success).toBe(false);
  });
});
