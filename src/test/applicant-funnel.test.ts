import { describe, it, expect } from "vitest";
import { funnelStage, type FunnelInput } from "@/lib/applicant-funnel";

const base: FunnelInput = { hasProfile: true, profileStatus: "registriert", lastSeenAt: null, contractSigned: false, kycStatus: null, applicationRejected: false };

describe("Bewerber-Stand", () => {
  it("Konto angelegt ohne Login zählt nicht als Portal betreten", () => {
    expect(funnelStage(base)).toBe("nicht_betreten");
  });
  it("eingeloggt, Vertrag oder Ausweis fehlt = Onboarding offen", () => {
    expect(funnelStage({ ...base, lastSeenAt: "2026-12-01", contractSigned: true })).toBe("onboarding_offen");
    expect(funnelStage({ ...base, lastSeenAt: "2026-12-01", kycStatus: "eingereicht" })).toBe("onboarding_offen");
  });
  it("Vertrag und Ausweis eingereicht = bereit zur Freischaltung", () => {
    expect(funnelStage({ ...base, lastSeenAt: "2026-12-01", contractSigned: true, kycStatus: "eingereicht" })).toBe("bereit");
  });
  it("abgelehnter Ausweis ist nicht eingereicht", () => {
    expect(funnelStage({ ...base, lastSeenAt: "2026-12-01", contractSigned: true, kycStatus: "abgelehnt" })).toBe("onboarding_offen");
  });
  it("manuell angenommen = freigeschaltet", () => {
    expect(funnelStage({ ...base, profileStatus: "angenommen" })).toBe("freigeschaltet");
  });
});
