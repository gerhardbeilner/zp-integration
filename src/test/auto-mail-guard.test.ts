import { describe, expect, it } from "vitest";
import { buildAutoMailDedupeKey, evaluateAutoMailGuard, type AutoMailGuardInput } from "@/lib/auto-mail-guard";

const base: AutoMailGuardInput = {
  paused: false,
  kindEnabled: true,
  berlinHour: 11,
  windowStartHour: 8,
  windowEndHour: 20,
  unsubscribedOrBounced: false,
  alreadyRepliedOrCompleted: false,
  sentToPersonToday: 0,
  maxPerPersonPerDay: 1,
  sentForKindTotal: 0,
  maxPerKind: 2,
  senderSentToday: 10,
  senderDailyLimit: 75,
  recentBounceRatePct: 1.2,
  maxBounceRatePct: 5,
};

describe("auto-mail-guard", () => {
  it("erlaubt Versand wenn alle Regeln erfüllt sind", () => {
    expect(evaluateAutoMailGuard(base)).toEqual({ allow: true });
  });

  it("blockiert außerhalb von 8–20 Uhr", () => {
    expect(evaluateAutoMailGuard({ ...base, berlinHour: 7 }).allow).toBe(false);
    expect(evaluateAutoMailGuard({ ...base, berlinHour: 20 }).allow).toBe(false);
  });

  it("blockiert bei Tageslimit pro Person (max 1/Tag) und max 2 pro Art", () => {
    expect(evaluateAutoMailGuard({ ...base, sentToPersonToday: 1 }).allow).toBe(false);
    expect(evaluateAutoMailGuard({ ...base, sentForKindTotal: 2 }).allow).toBe(false);
  });

  it("blockiert bei Abmeldung, Antwort/Erledigung, Absender-Limit und hoher Bounce-Rate", () => {
    expect(evaluateAutoMailGuard({ ...base, unsubscribedOrBounced: true }).allow).toBe(false);
    expect(evaluateAutoMailGuard({ ...base, alreadyRepliedOrCompleted: true }).allow).toBe(false);
    expect(evaluateAutoMailGuard({ ...base, senderSentToday: 75 }).allow).toBe(false);
    expect(evaluateAutoMailGuard({ ...base, recentBounceRatePct: 5 }).allow).toBe(false);
  });

  it("erzeugt stabilen Dedupe-Schlüssel", () => {
    expect(buildAutoMailDedupeKey("app-1", "no_booking_24h", 1)).toBe("app-1:no_booking_24h:1");
  });
});