import { describe, it, expect } from "vitest";
import { onboardingPosition, isStuckStage, type OnboardingPositionInput } from "@/lib/onboarding-position";

const base: OnboardingPositionInput = { hasAccount: true, profileStatus: "registriert", lastSeenAt: "2026-12-01", contractSigned: false, kycStatus: null, hasAssignment: false };

describe("Stand im Bewerbungsweg", () => {
  it("Konto vorhanden, kein Vertrag = ohne Vertrag", () => {
    expect(onboardingPosition(base).key).toBe("ohne_vertrag");
    expect(onboardingPosition({ ...base, lastSeenAt: null }).key).toBe("ohne_vertrag");
  });
  it("Vertrag unterschrieben, Ausweis fehlt = ohne Ausweis", () => {
    const p = onboardingPosition({ ...base, contractSigned: true });
    expect(p.key).toBe("ohne_ausweis");
    expect(p.missing).toBe("das Foto vom Ausweis");
  });
  it("abgelehnter Ausweis zählt als fehlend und verlangt ein neues Foto", () => {
    const p = onboardingPosition({ ...base, contractSigned: true, kycStatus: "abgelehnt" });
    expect(p.key).toBe("ohne_ausweis");
    expect(p.missing).toBe("ein neues Foto vom Ausweis");
  });
  it("Ausweis hochgeladen, noch nicht Mitarbeiter = bereit zur Freischaltung", () => {
    expect(onboardingPosition({ ...base, contractSigned: true, kycStatus: "eingereicht" }).key).toBe("bereit");
  });
  it("Mitarbeiter ohne Auftrag = freigeschaltet ohne Auftrag", () => {
    expect(onboardingPosition({ ...base, profileStatus: "angenommen", contractSigned: true, kycStatus: "verifiziert" }).key).toBe("ohne_auftrag");
  });
  it("Mitarbeiter mit Auftrag hängt nirgends", () => {
    const p = onboardingPosition({ ...base, profileStatus: "angenommen", contractSigned: true, kycStatus: "verifiziert", hasAssignment: true });
    expect(p.key).toBe("aktiv");
    expect(isStuckStage(p.key)).toBe(false);
  });
  it("abgelehnte und deaktivierte Personen hängen nirgends", () => {
    expect(isStuckStage(onboardingPosition({ ...base, profileStatus: "abgelehnt" }).key)).toBe(false);
    expect(isStuckStage(onboardingPosition({ ...base, profileStatus: "deaktiviert" }).key)).toBe(false);
  });
  it("ohne Konto gibt es keinen Portal-Schritt", () => {
    expect(onboardingPosition({ ...base, hasAccount: false }).key).toBe("kein_konto");
  });
  it("listet erledigte und offene Schritte", () => {
    const steps = onboardingPosition({ ...base, contractSigned: true }).steps;
    expect(steps.find((s) => s.label === "Arbeitsvertrag unterschrieben")?.done).toBe(true);
    expect(steps.find((s) => s.label === "Ausweis hochgeladen")?.done).toBe(false);
  });
});
