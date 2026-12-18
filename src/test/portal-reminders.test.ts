import { describe, it, expect } from "vitest";
import { nextPortalReminder, isReminderHour, normalizePhone, toSenderId, type PortalReminderInput } from "@/lib/portal-reminders";

const now = new Date("2026-12-10T12:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const base: PortalReminderInput = {
  now, accountCreatedAt: ago(1), lastSeenAt: null, contractSignedAt: null, idUploaded: false,
  status: "registriert", activatedAt: null, hasBooking: false, lastActivityAt: null, alreadySent: new Set(),
};

describe("Portal-Erinnerungen", () => {
  it("nicht eingeloggt: erst nach 2 Stunden", () => {
    expect(nextPortalReminder(base)).toBeNull();
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(3) })).toBe("not_logged_in_2h");
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(30) })).toBe("not_logged_in_24h");
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(80) })).toBe("not_logged_in_72h");
  });
  it("sendet keine Stufe zweimal", () => {
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(30), alreadySent: new Set(["not_logged_in_24h"]) })).toBeNull();
  });
  it("eingeloggt, Onboarding offen: nach 24 und 72 Stunden", () => {
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(25) })).toBe("onboarding_open_24h");
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(73) })).toBe("onboarding_open_72h");
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(5) })).toBeNull();
  });
  it("Onboarding fertig, aber nicht freigeschaltet: keine Erinnerung (Admin ist dran)", () => {
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(100), contractSignedAt: ago(90), idUploaded: true })).toBeNull();
  });
  it("freigeschaltet ohne Buchung: nach 24 und 72 Stunden", () => {
    const a = { ...base, lastSeenAt: ago(100), status: "angenommen", activatedAt: ago(30) };
    expect(nextPortalReminder(a)).toBe("no_booking_after_activation_24h");
    expect(nextPortalReminder({ ...a, activatedAt: ago(80) })).toBe("no_booking_after_activation_72h");
  });
  it("inaktiv seit 7 Tagen", () => {
    const a = { ...base, lastSeenAt: ago(200), status: "angenommen", hasBooking: true, lastActivityAt: ago(24 * 7 + 1) };
    expect(nextPortalReminder(a)).toBe("inactive_7d");
    expect(nextPortalReminder({ ...a, lastActivityAt: ago(24) })).toBeNull();
  });
  it("Erinnerungen nur 8–21 Uhr", () => {
    expect(isReminderHour(7)).toBe(false);
    expect(isReminderHour(8)).toBe(true);
    expect(isReminderHour(20)).toBe(true);
    expect(isReminderHour(21)).toBe(false);
  });
  it("Telefonnummern und Absender", () => {
    expect(normalizePhone("0151 234 56789")).toBe("+4915123456789");
    expect(normalizePhone("0049 151 23456789")).toBe("+4915123456789");
    expect(normalizePhone("abc")).toBeNull();
    expect(toSenderId("Muster GmbH & Co. KG")).toBe("MusterGmbHC");
  });
});
