/**
 * Regeln für Portal-Erinnerungen (Mail + SMS). Rein, ohne Datenbank – getestet in
 * src/test/portal-reminders.test.ts.
 */
export type PortalReminderKind =
  | "not_logged_in_2h"
  | "not_logged_in_24h"
  | "not_logged_in_72h"
  | "onboarding_open_24h"
  | "onboarding_open_72h"
  | "no_booking_after_activation_24h"
  | "no_booking_after_activation_72h"
  | "inactive_7d";

export interface PortalReminderInput {
  now: Date;
  accountCreatedAt: string;
  lastSeenAt: string | null;
  contractSignedAt: string | null;
  idUploaded: boolean;
  status: string; // employee_status
  activatedAt: string | null; // Zeitpunkt der Freischaltung, falls bekannt
  hasBooking: boolean;
  lastActivityAt: string | null; // letzte Buchung/Auftragsaktivität
  alreadySent: ReadonlySet<string>;
}

const H = 3_600_000;

function hoursSince(now: Date, iso: string | null): number {
  if (!iso) return 0;
  return (now.getTime() - new Date(iso).getTime()) / H;
}

/** Liefert die eine fällige Erinnerung (oder null). Höchstens eine pro Lauf. */
export function nextPortalReminder(i: PortalReminderInput): PortalReminderKind | null {
  const pick = (steps: Array<[PortalReminderKind, number]>, since: number): PortalReminderKind | null => {
    // Nur die späteste fällige, noch nicht gesendete Stufe – frühere werden übersprungen.
    let due: PortalReminderKind | null = null;
    for (const [kind, h] of steps) if (since >= h) due = kind;
    if (!due || i.alreadySent.has(due)) return null;
    return due;
  };

  if (!i.lastSeenAt) {
    return pick(
      [["not_logged_in_2h", 2], ["not_logged_in_24h", 24], ["not_logged_in_72h", 72]],
      hoursSince(i.now, i.accountCreatedAt),
    );
  }

  const onboardingDone = !!i.contractSignedAt && i.idUploaded;
  if (!onboardingDone && i.status !== "angenommen") {
    return pick(
      [["onboarding_open_24h", 24], ["onboarding_open_72h", 72]],
      hoursSince(i.now, i.lastSeenAt),
    );
  }

  if (i.status === "angenommen" && !i.hasBooking) {
    const base = i.activatedAt ?? i.lastSeenAt;
    return pick(
      [["no_booking_after_activation_24h", 24], ["no_booking_after_activation_72h", 72]],
      hoursSince(i.now, base),
    );
  }

  if (i.status === "angenommen" && i.hasBooking) {
    const last = i.lastActivityAt ?? i.lastSeenAt;
    if (hoursSince(i.now, last) >= 24 * 7 && !i.alreadySent.has("inactive_7d")) return "inactive_7d";
  }
  return null;
}

/** Erinnerungen nur zwischen 8 und 21 Uhr (deutsche Zeit). Sofortnachrichten ignorieren das. */
export function isReminderHour(berlinHour: number): boolean {
  return berlinHour >= 8 && berlinHour < 21;
}

/** Normalisiert deutsche Handynummern auf E.164 (+49…). Liefert null bei Unbrauchbarem. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.replace(/[^\d+]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  else if (s.startsWith("0")) s = `+49${s.slice(1)}`;
  else if (!s.startsWith("+")) s = `+49${s}`;
  const digits = s.slice(1);
  if (!/^\d{8,15}$/.test(digits)) return null;
  return s;
}

/** Twilio erlaubt max. 11 alphanumerische Zeichen als Absender. */
export function toSenderId(name: string | null | undefined): string {
  const cleaned = (name ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 11);
  return cleaned || "Portal";
}

export function reminderTexts(kind: PortalReminderKind, ctx: { company: string; loginUrl: string; firstName: string }) {
  const hi = ctx.firstName ? `Hallo ${ctx.firstName}` : "Hallo";
  const u = ctx.loginUrl;
  switch (kind) {
    case "not_logged_in_2h":
    case "not_logged_in_24h":
    case "not_logged_in_72h":
      return {
        subject: `Ihr Zugang bei ${ctx.company} wartet`,
        mail: `${hi},\n\nIhr Zugang zum Mitarbeiter-Portal ist bereit, Sie haben sich aber noch nicht eingeloggt. Melden Sie sich mit Ihrer E-Mail-Adresse und dem Passwort aus unserer ersten Nachricht an.`,
        button: "Jetzt einloggen",
        sms: `${ctx.company}: Ihr Zugang zum Mitarbeiter-Portal wartet. Jetzt einloggen: ${u}`,
      };
    case "onboarding_open_24h":
    case "onboarding_open_72h":
      return {
        subject: "Nur noch wenige Schritte bis zum Start",
        mail: `${hi},\n\nes fehlen nur noch wenige Schritte (Arbeitsvertrag und Ausweis), dann können Sie loslegen. Das dauert nur ein paar Minuten.`,
        button: "Schritte abschließen",
        sms: `${ctx.company}: Nur noch Vertrag & Ausweis, dann geht's los. Hier weitermachen: ${u}`,
      };
    case "no_booking_after_activation_24h":
    case "no_booking_after_activation_72h":
      return {
        subject: "Ihr erster Auftrag wartet",
        mail: `${hi},\n\nSie sind freigeschaltet. Buchen Sie jetzt im Portal Ihren ersten Auftrag.`,
        button: "Ersten Auftrag buchen",
        sms: `${ctx.company}: Sie sind freigeschaltet! Buchen Sie jetzt Ihren ersten Auftrag: ${u}`,
      };
    case "inactive_7d":
      return {
        subject: "Neue Aufträge warten auf Sie",
        mail: `${hi},\n\nim Portal warten neue Aufträge auf Sie. Schauen Sie vorbei und buchen Sie Ihren nächsten Termin.`,
        button: "Zum Portal",
        sms: `${ctx.company}: Neue Aufträge warten auf Sie. Zum Portal: ${u}`,
      };
  }
}
