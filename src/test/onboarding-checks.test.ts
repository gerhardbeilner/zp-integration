import { describe, it, expect } from "vitest";
import {
  evaluateContractReadiness,
  findUnresolvedPlaceholders,
  isProfileCompleteForContract,
  renderWelcomeChatMessage,
  renderFaqText,
} from "@/lib/onboarding-checks";

describe("onboarding-checks", () => {
  it("erkennt unvollständige und vollständige Profile für den Vertrag", () => {
    expect(isProfileCompleteForContract({ birth_date: null, street: "Hauptstr. 1" })).toBe(false);
    expect(
      isProfileCompleteForContract({
        birth_date: "1995-04-10",
        street: "Hauptstr. 1",
        zip_code: "10115",
        city: "Berlin",
        employment_type: "minijob",
        employment_start_date: "2026-12-15",
      }),
    ).toBe(true);
  });

  it("erkennt unersetzte Platzhalter im Vertragstext", () => {
    expect(findUnresolvedPlaceholders("Vertrag für {{company_name}} und {firma_hrb}")).toEqual([
      "{{company_name}}",
      "{firma_hrb}",
    ]);
    expect(findUnresolvedPlaceholders("Vollständiger Text ohne Platzhalter.")).toEqual([]);
  });

  it("blockiert Vertrag bei fehlender Arbeitgeber-Unterschrift oder fehlendem Handelsregister", () => {
    const res = evaluateContractReadiness({
      companySignatureUrl: null,
      companyRegisterNumber: null,
      companyRegisterCourt: null,
      companyAddress: "Musterstraße 1",
      companyCeoName: "Max Mustermann",
    });
    expect(res.state).toBe("blocked");
    expect(res.blockReasons).toContain("Arbeitgeber-Unterschrift fehlt");
    expect(res.blockReasons).toContain("Handelsregister-Nummer / Registergericht fehlt");
  });

  it("blockiert Vertrag bei unersetzten Platzhaltern oder veralteter Vorlage", () => {
    const res = evaluateContractReadiness({
      companySignatureUrl: "signatures/boss.png",
      companyRegisterNumber: "HRB 12345",
      companyAddress: "Musterstraße 1",
      companyCeoName: "Max Mustermann",
      generatedContent: "Register: {firma_hrb}",
      contractUpdatedAt: "2026-12-01T10:00:00Z",
      templateUpdatedAt: "2026-12-04T10:00:00Z",
    });
    expect(res.state).toBe("blocked");
    expect(res.outdatedTemplate).toBe(true);
    expect(res.blockReasons.some((r) => r.includes("{firma_hrb}"))).toBe(true);
  });

  it("unterscheidet bereit, geöffnet und unterschrieben", () => {
    const base = {
      companySignatureUrl: "signatures/boss.png",
      companyRegisterNumber: "HRB 12345",
      companyAddress: "Musterstraße 1",
      companyCeoName: "Max Mustermann",
    };
    expect(evaluateContractReadiness(base).state).toBe("ready");
    expect(evaluateContractReadiness({ ...base, openedAt: "2026-12-03T12:00:00Z" }).state).toBe("opened");
    expect(evaluateContractReadiness({ ...base, signedAt: "2026-12-04T12:00:00Z" }).state).toBe("signed");
  });

  it("setzt Platzhalter in Teamleiter-Begrüßung und FAQ sauber ein", () => {
    const msg = renderWelcomeChatMessage({
      firstName: "Madeleine",
      companyName: "IT-Agentur UG",
      teamLeaderName: "Luisa Welken",
    });
    expect(msg).toContain("Hallo Madeleine,");
    expect(msg).toContain("Luisa Welken · IT-Agentur UG");
    expect(msg).not.toContain("{vorname}");

    const faq = renderFaqText("Start bei {firma} mit {teamleiter}", {
      companyName: "IT-Agentur UG",
      teamLeaderName: "Luisa Welken",
    });
    expect(faq).toBe("Start bei IT-Agentur UG mit Luisa Welken");
  });
});