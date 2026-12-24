import { describe, it, expect } from "vitest";
import { nextPortalReminder, isReminderHour, normalizePhone, toSenderId, reminderSendsSms, reminderTexts, portalAccessSms, type PortalReminderInput } from "@/lib/portal-reminders";

const now = new Date("2026-12-10T12:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const base: PortalReminderInput = {
  now, accountCreatedAt: ago(1), lastSeenAt: null, contractSignedAt: null, idUploaded: false,
  status: "registriert", alreadySent: new Set(),
};
const ctx = { company: "Muster GmbH", loginUrl: "https://portal.muster.de/login", firstName: "Anna" };
// Zeichen außerhalb des SMS-Standardalphabets machen eine SMS teurer (kürzere Segmente).
const GSM7 = /^[A-Za-z0-9 @£$¥èéùìòÇ\nØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà]*$/;

describe("Portal-Erinnerungen", () => {
  it("nicht eingeloggt: keine Erinnerung nach 2 Stunden, erst nach 24 und 72 Stunden", () => {
    expect(nextPortalReminder(base)).toBeNull();
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(3) })).toBeNull();
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(30) })).toBe("not_logged_in_24h");
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(80) })).toBe("not_logged_in_72h");
  });
  it("sendet keine Stufe zweimal", () => {
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(30), alreadySent: new Set(["not_logged_in_24h"]) })).toBeNull();
  });
  it("eingeloggt, Vertrag oder Ausweis offen: nach 24 und 72 Stunden", () => {
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(25) })).toBe("onboarding_open_24h");
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(73) })).toBe("onboarding_open_72h");
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(5) })).toBeNull();
  });
  it("nach 5 Tagen (120 h) eine letzte Erinnerung, nur per E-Mail", () => {
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(119) })).toBe("not_logged_in_72h");
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(121) })).toBe("not_logged_in_120h");
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(121) })).toBe("onboarding_open_120h");
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(121), alreadySent: new Set(["not_logged_in_120h"]) })).toBeNull();
    for (const kind of ["not_logged_in_120h", "onboarding_open_120h"] as const) {
      expect(reminderSendsSms(kind)).toBe(false);
      const t = reminderTexts(kind, ctx);
      expect(t.sms).toBeNull();
      expect(`${t.subject} ${t.mail}`).not.toMatch(/läuft .*ab|abgelaufen/);
    }
  });
  it("Altbestand: nach 14 Tagen keine automatische Erinnerung mehr", () => {
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(13 * 24) })).toBe("not_logged_in_120h");
    expect(nextPortalReminder({ ...base, accountCreatedAt: ago(15 * 24) })).toBeNull();
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(15 * 24) })).toBeNull();
  });
  it("Vertrag schon unterschrieben: Erinnerung nennt nur noch den Ausweis", () => {
    for (const kind of ["onboarding_open_24h", "onboarding_open_72h", "onboarding_open_120h"] as const) {
      const open = reminderTexts(kind, ctx);
      const idOnly = reminderTexts(kind, { ...ctx, contractSigned: true });
      expect(open.subject).toContain("Arbeitsvertrag");
      expect(idOnly.subject).toContain("Ausweis");
      expect(`${idOnly.subject} ${idOnly.mail} ${idOnly.sms ?? ""}`).not.toMatch(/zur Unterschrift bereit|noch nicht unterschrieben/);
    }
    const sms = reminderTexts("onboarding_open_24h", { ...ctx, contractSigned: true }).sms ?? "";
    expect(sms).toContain("Mitarbeiter-Portal");
    expect(sms).toContain("Ausweis");
    expect(sms.length).toBeLessThanOrEqual(160);
    expect(sms).toMatch(GSM7);
  });
  it("Onboarding fertig, aber nicht freigeschaltet: keine Erinnerung (Admin ist dran)", () => {
    expect(nextPortalReminder({ ...base, lastSeenAt: ago(100), contractSignedAt: ago(90), idUploaded: true })).toBeNull();
  });
  it("freigeschaltete Mitarbeiter bekommen keine automatische Erinnerung mehr", () => {
    const a = { ...base, lastSeenAt: ago(24 * 30), status: "angenommen" };
    expect(nextPortalReminder(a)).toBeNull();
    expect(nextPortalReminder({ ...a, lastSeenAt: null, accountCreatedAt: ago(80) })).toBeNull();
  });
  it("SMS nur bei der ersten Erinnerung (24 h), nach 72 h nur E-Mail", () => {
    expect(reminderSendsSms("not_logged_in_24h")).toBe(true);
    expect(reminderSendsSms("onboarding_open_24h")).toBe(true);
    expect(reminderSendsSms("not_logged_in_72h")).toBe(false);
    expect(reminderSendsSms("onboarding_open_72h")).toBe(false);
    expect(reminderTexts("not_logged_in_72h", ctx).sms).toBeNull();
    expect(reminderTexts("onboarding_open_72h", ctx).sms).toBeNull();
  });
  it("72-Stunden-Mail: Zugang läuft nicht ab", () => {
    const t = reminderTexts("not_logged_in_72h", ctx);
    expect(t.mail).toContain("Ihr Zugang bleibt für Sie bestehen");
    expect(`${t.subject} ${t.mail}`).not.toMatch(/läuft .*ab|abgelaufen/);
  });
  it("Erinnerungs-SMS nennen das Mitarbeiter-Portal und passen in eine SMS", () => {
    for (const kind of ["not_logged_in_24h", "onboarding_open_24h"] as const) {
      const sms = reminderTexts(kind, ctx).sms ?? "";
      expect(sms).toContain("Mitarbeiter-Portal");
      expect(sms).toContain(ctx.loginUrl);
      expect(sms.length).toBeLessThanOrEqual(160);
      expect(sms).toMatch(GSM7);
    }
  });
  it("SMS nach der Bewerbung: ohne Passwort, wenn die E-Mail rausging – sonst mit Zugangsdaten", () => {
    const i = { company: "Muster GmbH", loginUrl: ctx.loginUrl, email: "anna@example.com", password: "Geheim123x" };
    const short = portalAccessSms({ ...i, mailSent: true });
    expect(short).toContain("Mitarbeiter-Portal");
    expect(short).not.toContain(i.password);
    expect(short.length).toBeLessThanOrEqual(160);
    expect(short).toMatch(GSM7);
    const fallback = portalAccessSms({ ...i, mailSent: false });
    expect(fallback).toContain(i.password);
    expect(fallback).toContain(i.email);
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
