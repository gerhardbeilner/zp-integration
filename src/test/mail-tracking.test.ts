import { describe, it, expect } from "vitest";
import { portalEnteredAt, funnelStage } from "@/lib/applicant-funnel";
import { latestMailFailures, mailFailureText } from "@/lib/mail-status";
import { isTestFlag } from "@/lib/landing-application";

describe("Portal betreten", () => {
  it("der automatische Zeitstempel beim Anlegen des Kontos zählt nicht als Login", () => {
    const created = "2026-12-19T00:31:00.000Z";
    expect(portalEnteredAt(created, created)).toBeNull();
    expect(portalEnteredAt(created, "2026-12-19T00:31:00.400Z")).toBeNull();
    expect(portalEnteredAt(created, null)).toBeNull();
  });
  it("ein späterer Zeitstempel ist ein echter Besuch", () => {
    const seen = "2026-12-19T00:35:00.000Z";
    expect(portalEnteredAt("2026-12-19T00:31:00.000Z", seen)).toBe(seen);
  });
  it("frisch angelegtes Konto steht bei „Portal noch nicht betreten\"", () => {
    const created = "2026-12-19T00:31:00.000Z";
    expect(funnelStage({
      hasProfile: true, profileStatus: "registriert", lastSeenAt: portalEnteredAt(created, created),
      contractSigned: false, kycStatus: null, applicationRejected: false,
    })).toBe("nicht_betreten");
  });
});

describe("Mail-Fehler in der Bewerberliste", () => {
  const people = [{ id: "a1", emails: ["anna@example.com"] }, { id: "a2", emails: ["ben@example.com"] }];
  it("zeigt den Grund, wenn keine Mail rausging", () => {
    const r = latestMailFailures(people, {}, [
      { recipient_email: "Anna@example.com", error_message: "no_sender", created_at: "2026-12-19T00:31:00Z" },
    ]);
    expect(r["a1"]?.failed_reason).toContain("kein Absender");
    expect(r["a2"]).toBeUndefined();
  });
  it("ein späterer erfolgreicher Versand überschreibt den Fehler", () => {
    const failures = [{ recipient_email: "anna@example.com", error_message: "send_failed: Resend 403", created_at: "2026-12-19T00:31:00Z" }];
    expect(latestMailFailures(people, { a1: { created_at: "2026-12-19T09:00:00Z" } }, failures)["a1"]).toBeUndefined();
    expect(latestMailFailures(people, { a1: { created_at: "2026-12-18T09:00:00Z" } }, failures)["a1"]?.failed_reason).toContain("Resend 403");
  });
  it("übersetzt die Fehlercodes", () => {
    expect(mailFailureText("no_resend_key")).toContain("Resend-Schlüssel");
    expect(mailFailureText("send_failed")).toContain("abgelehnt");
  });
});

describe("Testbewerbung", () => {
  it("nur ein ausdrückliches Ja ist ein Test – echte Bewerber werden nie als Test behandelt", () => {
    expect(isTestFlag(true)).toBe(true);
    expect(isTestFlag("true")).toBe(true);
    for (const v of [undefined, null, false, "false", "0", "", 0, "nein"]) expect(isTestFlag(v)).toBe(false);
  });
});
