import { describe, it, expect } from "vitest";
import { flowTarget, isReachableDuringFlow, visibleNavItems } from "@/lib/employee-nav";

const done = { profileComplete: true, contractPending: false, kycOpen: false, onboardingDone: true };
const items = [
  { url: "/dashboard", requiresActive: false },
  { url: "/contract", requiresActive: false },
  { url: "/appointments", requiresActive: true },
  { url: "/tasks", requiresActive: true },
  { url: "/faq", requiresActive: false },
  { url: "/settings", requiresActive: false },
];

describe("Bewerber-Menü und Pflicht-Ablauf", () => {
  it("führt der Reihe nach durch Daten, Vertrag, Ausweis und Einführung", () => {
    expect(flowTarget({ ...done, profileComplete: false, contractPending: true, kycOpen: true })).toBe("/complete-profile");
    expect(flowTarget({ ...done, contractPending: true, kycOpen: true })).toBe("/contract");
    expect(flowTarget({ ...done, kycOpen: true })).toBe("/verification");
    expect(flowTarget({ ...done, onboardingDone: false })).toBe("/onboarding");
    expect(flowTarget(done)).toBeNull();
  });
  it("sperrt freigeschaltete Mitarbeiter nicht mehr wegen eines fehlenden Ausweises", () => {
    expect(flowTarget({ ...done, kycOpen: true, approved: true })).toBeNull();
    expect(flowTarget({ ...done, kycOpen: true, approved: false })).toBe("/verification");
    expect(flowTarget({ ...done, contractPending: true, kycOpen: true, approved: true })).toBe("/contract");
  });
  it("lässt „Passwort ändern“, Hilfe und Chat im Pflicht-Ablauf offen", () => {
    expect(isReachableDuringFlow("/settings", "/contract")).toBe(true);
    expect(isReachableDuringFlow("/faq", "/contract")).toBe(true);
    expect(isReachableDuringFlow("/chat", "/contract")).toBe(true);
    expect(isReachableDuringFlow("/dashboard", "/contract")).toBe(false);
  });
  it("zeigt neuen Bewerbern nur, was sich öffnen lässt", () => {
    expect(visibleNavItems(items, { isActive: false, target: "/contract" }).map((i) => i.url)).toEqual(["/contract", "/faq", "/settings"]);
  });
  it("blendet Termin und Aufträge bis zur Freischaltung aus", () => {
    expect(visibleNavItems(items, { isActive: false, target: null }).map((i) => i.url)).toEqual(["/dashboard", "/contract", "/faq", "/settings"]);
  });
  it("zeigt freigeschalteten Mitarbeitern alles", () => {
    expect(visibleNavItems(items, { isActive: true, target: null })).toHaveLength(items.length);
  });
});
