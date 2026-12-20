import { describe, expect, it } from "vitest";
import { checkSendAllowance } from "../../supabase/functions/_shared/send-guard.ts";
import { RESET_UNAVAILABLE, resetMailboxRow } from "../../supabase/functions/_shared/password-reset.ts";

// Zählt nie Mails: Kontingente sind in diesen Tests nicht das Thema.
const admin = {
  from: () => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "gte", "in", "eq", "is"]) q[m] = () => q;
    q["then"] = (resolve: (v: { count: number; error: null }) => void) => resolve({ count: 0, error: null });
    return q;
  },
};

describe("Passwort vergessen", () => {
  it("die alte Versandsperre blockiert weiterhin alle anderen Mails der Backend-Funktionen", async () => {
    const res = await checkSendAllowance(admin, "t1", "transactional");
    expect(res).toMatchObject({ allowed: false, reason: "mailless_mode" });
  });

  it("die Passwort-Mail geht trotz der alten Versandsperre raus", async () => {
    const res = await checkSendAllowance(admin, "t1", "transactional", new Date(), { bypassMailless: true });
    expect(res.allowed).toBe(true);
  });

  it("meldet der Anmeldeseite, wenn der Versand grundsätzlich nicht möglich ist", () => {
    expect(RESET_UNAVAILABLE.ok).toBe(false);
  });

  it("legt die gesendete Mail im Postfach ab, aber ohne den Rücksetz-Link", () => {
    const row = resetMailboxRow({
      tenantId: "t1", senderEmail: "info@firma.de", recipient: " Max@Example.com ",
      subject: "Passwort zurücksetzen – Firma", profileId: "p1", providerId: "re_123",
    });
    expect(row).toMatchObject({
      direction: "out", to_email: "max@example.com", peer_email: "max@example.com",
      from_email: "info@firma.de", tenant_id: "t1", profile_id: "p1", provider_id: "re_123", handled: true,
    });
    expect(JSON.stringify(row)).not.toMatch(/token_hash|https?:\/\//);
  });
});
