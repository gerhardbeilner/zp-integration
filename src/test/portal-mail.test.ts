import { describe, it, expect } from "vitest";
import { portalMailKey, redactPassword } from "@/lib/portal-mail";
import { renderMail } from "@/lib/mail-template";

const sig = { company: "Muster GmbH", email: "info@muster.de" };

describe("automatische Portal-Mails", () => {
  it("speichert das Passwort nicht im Postfach-Verlauf", () => {
    const stored = redactPassword("Portal: https://portal.muster.de/login\nE-Mail: a@b.de\nPasswort: bhje8cTLUp\n\nBitte ändern.");
    expect(stored).not.toContain("bhje8cTLUp");
    expect(stored).toContain("E-Mail: a@b.de");
    expect(stored).toContain("Bitte ändern.");
  });

  it("sendet denselben Inhalt nur einmal, geänderte Zugangsdaten aber erneut", () => {
    const first = portalMailKey("portal-access-1", "Passwort: alt");
    expect(portalMailKey("portal-access-1", "Passwort: alt")).toBe(first);
    expect(portalMailKey("portal-access-1", "Passwort: neu")).not.toBe(first);
    expect(portalMailKey("portal-access-2", "Passwort: alt")).not.toBe(first);
  });

  it("zeigt Überschrift und Login-Knopf in HTML und Klartext", () => {
    const { html, text } = renderMail({
      text: "Ihr Zugang ist eingerichtet.", signature: sig, kind: "employee",
      headline: "Ihre Bewerbung ist eingegangen", button: { label: "Jetzt einloggen", url: "https://portal.muster.de/login" },
    });
    expect(html).toContain("Ihre Bewerbung ist eingegangen</h1>");
    expect(html).toContain('href="https://portal.muster.de/login"');
    expect(text).toContain("Jetzt einloggen: https://portal.muster.de/login");
  });

  it("lässt einen Knopf mit unsicherer Adresse weg", () => {
    const { html } = renderMail({ text: "x", signature: sig, kind: "employee", button: { label: "Klick", url: "javascript:alert(1)" } });
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("Klick");
  });
});
