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

import { resolveMailSender, withResolvedSenders } from "@/lib/mail-sender";

describe("Absender ohne Pflicht-Eingabe", () => {
  const firma = { id: "t1", name: "it 4 tax GmbH", domain: "heim-jobs.com", primary_domain: null, company_email: null };

  it("nimmt info@ der Firmen-Domain, wenn nichts eingetragen ist", () => {
    expect(resolveMailSender(null, firma)).toEqual({ email: "info@heim-jobs.com", name: "it 4 tax GmbH", source: "standard" });
    expect(resolveMailSender({ sender_email: "  ", sender_name: null }, firma)?.email).toBe("info@heim-jobs.com");
  });
  it("nimmt die Kontakt-E-Mail der Firma, wenn sie zur Firmen-Domain gehört", () => {
    expect(resolveMailSender(null, { ...firma, company_email: "Bewerbung@heim-jobs.com" }))
      .toEqual({ email: "bewerbung@heim-jobs.com", name: "it 4 tax GmbH", source: "firma" });
  });
  it("nimmt keine Kontakt-E-Mail einer fremden Domain", () => {
    expect(resolveMailSender(null, { ...firma, company_email: "chef@gmail.com" })?.email).toBe("info@heim-jobs.com");
  });
  it("lässt eine eigens eingetragene Adresse gewinnen", () => {
    expect(resolveMailSender({ sender_email: "karriere@heim-jobs.com", sender_name: "Team Karriere" }, { ...firma, company_email: "bewerbung@heim-jobs.com" }))
      .toEqual({ email: "karriere@heim-jobs.com", name: "Team Karriere", source: "eigener" });
  });
  it("nutzt die Hauptdomain ohne www/portal", () => {
    expect(resolveMailSender(null, { ...firma, primary_domain: "https://portal.dieit-jobs.com/" })?.email).toBe("info@dieit-jobs.com");
  });
  it("hat ohne Domain und ohne Adresse keinen Absender", () => {
    expect(resolveMailSender(null, { id: "t2", name: "Ohne Domain", domain: "", primary_domain: null, company_email: "x@gmail.com" })).toBeNull();
    expect(resolveMailSender(null, null)).toBeNull();
  });
  it("ergänzt jede Firma ohne Eintrag und lässt den Lead-Topf unverändert", () => {
    const rows = withResolvedSenders(
      [{ tenant_id: "t1", sender_email: null, sender_name: null }, { tenant_id: null, sender_email: "pool@x.de", sender_name: "Pool" }],
      [firma, { id: "t3", name: "Portalmitarbeiter", domain: "portalmitarbeiter.com" }],
    );
    expect(rows.map((r) => [r.tenant_id, r.sender_email])).toEqual([
      ["t1", "info@heim-jobs.com"], [null, "pool@x.de"], ["t3", "info@portalmitarbeiter.com"],
    ]);
  });
});
