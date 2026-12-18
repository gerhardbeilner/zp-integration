export type AutoMailKind =
  | "no_booking_24h"
  | "no_booking_72h"
  | "interview_reminder_1h"
  | "registration_pending_24h"
  | "registration_pending_72h";

export const AUTO_MAIL_KIND_LABELS: Record<AutoMailKind, string> = {
  no_booking_24h: "Kein Termin gebucht (nach 24 Std.)",
  no_booking_72h: "Kein Termin gebucht (nach 3 Tagen)",
  interview_reminder_1h: "Erinnerung vor gebuchtem Interview (1 Std.)",
  registration_pending_24h: "Registrierung noch offen (nach 24 Std.)",
  registration_pending_72h: "Registrierung noch offen (nach 3 Tagen)",
};

export interface AutoMailGuardInput {
  paused: boolean;
  kindEnabled: boolean;
  berlinHour: number;
  windowStartHour: number;
  windowEndHour: number;
  unsubscribedOrBounced: boolean;
  alreadyRepliedOrCompleted: boolean;
  sentToPersonToday: number;
  maxPerPersonPerDay: number;
  sentForKindTotal: number;
  maxPerKind: number;
  senderSentToday: number;
  senderDailyLimit: number;
  recentBounceRatePct: number;
  maxBounceRatePct: number;
}

export type AutoMailDecision =
  | { allow: true }
  | { allow: false; reason: string };

export function getBerlinHour(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  return Number.isFinite(h) ? h % 24 : 0;
}

export function evaluateAutoMailGuard(input: AutoMailGuardInput): AutoMailDecision {
  if (input.paused) return { allow: false, reason: "Automatische Mails sind pausiert" };
  if (!input.kindEnabled) return { allow: false, reason: "Diese Erinnerungsart ist deaktiviert" };
  if (input.recentBounceRatePct >= input.maxBounceRatePct) {
    return {
      allow: false,
      reason: `Automatischer Stopp: Bounce-/Beschwerderate (${input.recentBounceRatePct.toFixed(1)} %) zu hoch`,
    };
  }
  if (input.berlinHour < input.windowStartHour || input.berlinHour >= input.windowEndHour) {
    return {
      allow: false,
      reason: `Außerhalb des Versandfensters (${input.windowStartHour}–${input.windowEndHour} Uhr)`,
    };
  }
  if (input.unsubscribedOrBounced) {
    return { allow: false, reason: "Adresse ist abgemeldet oder unzustellbar" };
  }
  if (input.alreadyRepliedOrCompleted) {
    return { allow: false, reason: "Person hat bereits geantwortet oder Schritt erledigt" };
  }
  if (input.sentToPersonToday >= input.maxPerPersonPerDay) {
    return { allow: false, reason: "Tageslimit pro Person erreicht (max. 1/Tag)" };
  }
  if (input.sentForKindTotal >= input.maxPerKind) {
    return { allow: false, reason: `Maximale Anzahl für diese Art erreicht (max. ${input.maxPerKind})` };
  }
  if (input.senderSentToday >= input.senderDailyLimit) {
    return { allow: false, reason: "Tageslimit des Absenders erreicht (inkl. Lead-Mails)" };
  }
  return { allow: true };
}

export function buildAutoMailDedupeKey(applicationId: string, kind: AutoMailKind, attemptNo: number): string {
  return `${applicationId}:${kind}:${attemptNo}`;
}