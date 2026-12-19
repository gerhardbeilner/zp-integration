/**
 * Regeln für Portal-Erinnerungen (Mail + SMS). Rein, ohne Datenbank – getestet in
 * src/test/portal-reminders.test.ts.
 */
export type PortalReminderKind =
  | "not_logged_in_24h"
  | "not_logged_in_72h"
  | "onboarding_open_24h"
  | "onboarding_open_72h";

export interface PortalReminderInput {
  now: Date;
  accountCreatedAt: string;
  /** Erster echter Portal-Besuch (siehe portalEnteredAt), sonst null. */
  lastSeenAt: string | null;
  contractSignedAt: string | null;
  idUploaded: boolean;
  status: string; // employee_status
  alreadySent: ReadonlySet<string>;
}

const H = 3_600_000;

function hoursSince(now: Date, iso: string | null): number {
  if (!iso) return 0;
  return (now.getTime() - new Date(iso).getTime()) / H;
}

/**
 * Liefert die eine fällige Erinnerung (oder null). Höchstens eine pro Lauf.
 * Erinnert wird nur bis zum fertigen Onboarding: freigeschaltete Mitarbeiter betreut der Admin persönlich.
 */
export function nextPortalReminder(i: PortalReminderInput): PortalReminderKind | null {
  if (i.status !== "registriert") return null;
  const pick = (steps: Array<[PortalReminderKind, number]>, since: number): PortalReminderKind | null => {
    // Nur die späteste fällige, noch nicht gesendete Stufe – frühere werden übersprungen.
    let due: PortalReminderKind | null = null;
    for (const [kind, h] of steps) if (since >= h) due = kind;
    if (!due || i.alreadySent.has(due)) return null;
    return due;
  };

  if (!i.lastSeenAt) {
    return pick(
      [["not_logged_in_24h", 24], ["not_logged_in_72h", 72]],
      hoursSince(i.now, i.accountCreatedAt),
    );
  }

  const onboardingDone = !!i.contractSignedAt && i.idUploaded;
  if (onboardingDone) return null;
  return pick(
    [["onboarding_open_24h", 24], ["onboarding_open_72h", 72]],
    hoursSince(i.now, i.lastSeenAt),
  );
}

/** SMS kostet Geld: nur die erste Erinnerung (24 h) geht zusätzlich per SMS raus, die zweite nur per E-Mail. */
export function reminderSendsSms(kind: PortalReminderKind): boolean {
  return kind === "not_logged_in_24h" || kind === "onboarding_open_24h";
}

/**
 * SMS direkt nach der Bewerbung. Kam die E-Mail mit den Zugangsdaten an, bleibt die SMS kurz und ohne Passwort.
 * Nur wenn die E-Mail nicht rausging, stehen die Zugangsdaten in der SMS – sonst käme der Bewerber gar nicht ins Portal.
 */
export function portalAccessSms(i: { company: string; loginUrl: string; email: string; password: string; mailSent: boolean }): string {
  if (i.mailSent) {
    return `${i.company}: Danke für Ihre Bewerbung! Ihr Zugang zum Mitarbeiter-Portal ist bereit, Zugangsdaten per E-Mail. Login: ${i.loginUrl}`;
  }
  return `${i.company}: Danke für Ihre Bewerbung! Ihr Zugang zum Mitarbeiter-Portal: ${i.loginUrl} E-Mail: ${i.email} Passwort: ${i.password}`;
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

export function reminderTexts(kind: PortalReminderKind, ctx: { company: string; loginUrl: string; firstName: string }): { subject: string; mail: string; button: string; sms: string | null } {
  const hi = ctx.firstName ? `Hallo ${ctx.firstName}` : "Hallo";
  const u = ctx.loginUrl;
  switch (kind) {
    case "not_logged_in_24h":
      return {
        subject: `Ihr Zugang bei ${ctx.company} wartet auf Sie`,
        mail: `${hi},\n\nIhr Zugang zum Mitarbeiter-Portal ist bereit, Sie haben sich aber noch nicht eingeloggt. Melden Sie sich mit Ihrer E-Mail-Adresse und dem Passwort aus unserer ersten Nachricht an. Im Portal sehen Sie alle Details und Ihren Arbeitsvertrag.`,
        button: "Jetzt einloggen",
        sms: `${ctx.company}: Ihr Zugang zum Mitarbeiter-Portal wartet noch auf Sie. Jetzt einloggen: ${u}`,
      };
    case "not_logged_in_72h":
      return {
        subject: "Können wir Ihnen beim Start helfen?",
        mail: `${hi},\n\nwir haben gesehen, dass Sie sich noch nicht im Mitarbeiter-Portal angemeldet haben. Ihr Zugang bleibt für Sie bestehen.\n\nGibt es Fragen zum Ablauf oder zum Arbeitsvertrag? Antworten Sie einfach kurz auf diese E-Mail, wir helfen Ihnen gern weiter.`,
        button: "Zum Mitarbeiter-Portal",
        sms: null,
      };
    case "onboarding_open_24h":
      return {
        subject: "Ihr Arbeitsvertrag liegt zur Unterschrift bereit",
        mail: `${hi},\n\nes fehlen nur noch wenige Schritte (Arbeitsvertrag und Ausweis), dann können Sie loslegen. Das dauert nur ein paar Minuten.`,
        button: "Schritte abschließen",
        sms: `${ctx.company}: Ihr Arbeitsvertrag liegt im Mitarbeiter-Portal zur Unterschrift bereit (ca. 2 Min.): ${u}`,
      };
    case "onboarding_open_72h":
      return {
        subject: "Fragen zum Arbeitsvertrag?",
        mail: `${hi},\n\nIhr Arbeitsvertrag und der Ausweis-Schritt sind im Mitarbeiter-Portal noch offen. Gibt es Fragen oder Unklarheiten zum Vertrag? Antworten Sie einfach kurz auf diese E-Mail, wir helfen Ihnen gern weiter.`,
        button: "Im Portal weitermachen",
        sms: null,
      };
  }
}
