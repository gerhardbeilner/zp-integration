// Neuer Bewerbungsweg: Stand eines Bewerbers allein aus erfassten Ereignissen.
// "Konto angelegt" zählt nie als "Portal betreten" – erst ein erfasster Login (last_seen_at).
export type FunnelStage = "kein_konto" | "nicht_betreten" | "onboarding_offen" | "bereit" | "freigeschaltet" | "abgelehnt";

export interface FunnelInput {
  hasProfile: boolean;
  profileStatus: string | null;
  lastSeenAt: string | null;
  contractSigned: boolean;
  kycStatus: string | null;
  applicationRejected: boolean;
}

export function kycSubmitted(status: string | null): boolean {
  return !!status && status !== "nicht_gestartet" && status !== "abgelehnt";
}

export function funnelStage(i: FunnelInput): FunnelStage {
  if (i.profileStatus === "abgelehnt" || i.profileStatus === "deaktiviert") return "abgelehnt";
  if (!i.hasProfile) return i.applicationRejected ? "abgelehnt" : "kein_konto";
  if (i.profileStatus === "angenommen") return "freigeschaltet";
  if (!i.lastSeenAt) return "nicht_betreten";
  if (!i.contractSigned || !kycSubmitted(i.kycStatus)) return "onboarding_offen";
  return "bereit";
}
