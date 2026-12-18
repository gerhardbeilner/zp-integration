import { describe, it, expect } from "vitest";
import { hasMailSender, senderMatchesDomains } from "@/lib/mail-sender";

describe("Mail-Absender je Firma", () => {
  it("gilt als vorhanden, sobald eine Absender-Adresse hinterlegt ist", () => {
    expect(hasMailSender({ sender_email: "info@heim-jobs.com" })).toBe(true);
  });
  it("fehlt ohne Adresse oder ohne Eintrag", () => {
    expect(hasMailSender({ sender_email: "  " })).toBe(false);
    expect(hasMailSender({ sender_email: null })).toBe(false);
    expect(hasMailSender(undefined)).toBe(false);
  });
  it("erlaubt Adressen der Firmen-Domain und ihrer Subdomains", () => {
    expect(senderMatchesDomains("info@heim-jobs.com", ["heim-jobs.com"])).toBe(true);
    expect(senderMatchesDomains("Team@mail.heim-jobs.com", ["https://portal.heim-jobs.com/"])).toBe(true);
  });
  it("lehnt Adressen fremder Domains ab", () => {
    expect(senderMatchesDomains("info@dieit-jobs.com", ["heim-jobs.com", null])).toBe(false);
    expect(senderMatchesDomains("info@evilheim-jobs.com", ["heim-jobs.com"])).toBe(false);
    expect(senderMatchesDomains("kein-at-zeichen", ["heim-jobs.com"])).toBe(false);
  });
});
