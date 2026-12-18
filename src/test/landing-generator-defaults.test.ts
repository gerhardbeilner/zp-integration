// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  LANDING_APPLICATIONS_ENDPOINT,
  landingPortalUrl,
  landingSaveErrorMessage,
  validateLandingBasics,
  withLandingConnectionDefaults,
} from "@/lib/landing-generator-defaults";

describe("Landing-Generator: feste Verbindungsdaten", () => {
  it("verwendet den öffentlichen Bewerbungs-Endpunkt des Portals", () => {
    expect(LANDING_APPLICATIONS_ENDPOINT).toBe(
      "https://portalmitarbeiter.com/api/public/applications",
    );
  });

  it("ersetzt alte Verbindungsdaten beim Speichern und Exportieren", () => {
    const result = withLandingConnectionDefaults({
      landing_domain: "heim-jobs.com",
      api_endpoint: "https://alt.example.com/api/public/applications",
      portal_url: "https://alt-portal.example.com",
      flow_type: "fast",
    });

    expect(result.api_endpoint).toBe(LANDING_APPLICATIONS_ENDPOINT);
    expect(result.portal_url).toBe("https://portal.heim-jobs.com");
  });

  it("verändert die Portal-Adresse bestehender Vermittlungsseiten nicht", () => {
    const result = withLandingConnectionDefaults({
      landing_domain: "vermittlung.example.com",
      api_endpoint: "",
      portal_url: "https://bestand.example.com",
      flow_type: "broker",
    });

    expect(result.portal_url).toBe("https://bestand.example.com");
  });

  it("bildet die Portal-Adresse automatisch aus der Landing-Domain", () => {
    expect(landingPortalUrl("heim-jobs.com")).toBe("https://portal.heim-jobs.com");
    expect(landingPortalUrl("https://www.dieit-jobs.com/")).toBe(
      "https://portal.dieit-jobs.com",
    );
  });

  it("liefert bei einer fehlenden oder ungültigen Domain keine falsche Portal-Adresse", () => {
    expect(landingPortalUrl("")).toBe("");
    expect(landingPortalUrl("keine gültige domain")).toBe("");
  });
});

describe("Landing-Generator: Pflichtangaben vor dem Speichern", () => {
  const valid = {
    firmenname: "Heim-Jobs",
    email: "info@heim-jobs.com",
    landing_domain: "heim-jobs.com",
    tenant_id: "56eea8de-45e6-41a6-8b77-ed690e6ee387",
  };

  it("lässt vollständige Angaben durch", () => {
    expect(validateLandingBasics(valid)).toBeNull();
  });

  it("weist eine Domain im E-Mail-Feld verständlich zurück", () => {
    expect(validateLandingBasics({ ...valid, email: "heim-jobs.com" })).toContain("keine E-Mail-Adresse");
  });

  it("weist eine fehlende oder beschädigte Firmen-Zuordnung zurück", () => {
    expect(validateLandingBasics({ ...valid, tenant_id: "" })).toBe("Bitte die Firma auswählen.");
    expect(validateLandingBasics({ ...valid, tenant_id: `${valid.tenant_id}q` })).toContain("Firma neu auswählen");
  });

  it("zeigt Server-Prüffehler als Feldnamen statt als Rohdaten", () => {
    const raw = JSON.stringify([
      { validation: "uuid", code: "invalid_string", message: "Invalid uuid", path: ["tenant_id"] },
      { validation: "email", code: "invalid_string", message: "Invalid email", path: ["branding", "email"] },
    ]);
    expect(landingSaveErrorMessage(new Error(raw))).toBe("Bitte prüfen: Firma, Kontakt-E-Mail.");
    expect(landingSaveErrorMessage(new Error("Netzwerkfehler"))).toBe("Netzwerkfehler");
  });
});
