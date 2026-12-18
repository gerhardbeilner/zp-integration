// Massen-Reminder-Zentrale: Filter, Platzhalter und Vorab-Zählung. Rein und ohne
// Datenbank – getestet in src/test/mass-reminder.test.ts.
import type { StuckStage } from "./onboarding-position";

export const REMINDER_STAGES: { key: StuckStage; label: string; hint: string }[] = [
  { key: "ohne_vertrag", label: "Ohne Vertrag", hint: "Konto vorhanden, Vertrag nicht unterschrieben" },
  { key: "ohne_ausweis", label: "Ohne Ausweis", hint: "Vertrag unterschrieben, Ausweis fehlt" },
  { key: "bereit", label: "Bereit zur Freischaltung", hint: "Ausweis hochgeladen, noch nicht freigeschaltet" },
  { key: "ohne_auftrag", label: "Freigeschaltet ohne Auftrag", hint: "Mitarbeiter, aber kein Startauftrag" },
];

export const REMINDER_TAGS = ["vorname", "nachname", "firma", "portal_link", "was_fehlt"] as const;
export type ReminderTag = (typeof REMINDER_TAGS)[number];
export type ReminderVars = Record<ReminderTag, string>;

const TAG_ALIASES: Record<string, ReminderTag> = { direkt_link: "portal_link", link: "portal_link" };
const TAG_RE = /\{\{\s*([a-zA-Z_äöüÄÖÜ]+)\s*\}\}/g;

function resolveTag(name: string): ReminderTag | null {
  const n = name.toLowerCase();
  if ((REMINDER_TAGS as readonly string[]).includes(n)) return n as ReminderTag;
  return TAG_ALIASES[n] ?? null;
}

/** Platzhalter, die es nicht gibt (Tippfehler) – damit nie „{{vorrname}}“ beim Empfänger landet. */
export function unknownReminderTags(tpl: string): string[] {
  const out = new Set<string>();
  for (const m of tpl.matchAll(TAG_RE)) if (!resolveTag(m[1] ?? "")) out.add(m[1] ?? "");
  return [...out];
}

export function renderReminderTemplate(tpl: string, vars: ReminderVars): string {
  return tpl
    .replace(TAG_RE, (whole, name: string) => {
      const tag = resolveTag(name);
      return tag ? (vars[tag] ?? "").trim() : whole;
    })
    // Leerer Vorname: „Hallo ,“ → „Hallo,“
    .replace(/[ \t]+([,.!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ");
}

export function defaultReminderTemplate(stage: StuckStage): { subject: string; body: string; sms: string } {
  switch (stage) {
    case "ohne_vertrag":
      return {
        subject: "Ihr Arbeitsvertrag bei {{firma}} wartet auf Ihre Unterschrift",
        body: "Hallo {{vorname}},\n\nIhr Zugang bei {{firma}} ist eingerichtet. Es fehlt nur noch {{was_fehlt}} – das dauert etwa zwei Minuten.\n\nHier geht es direkt weiter:\n{{portal_link}}\n\nViele Grüße\nIhr Team von {{firma}}",
        sms: "{{firma}}: Hallo {{vorname}}, es fehlt nur noch {{was_fehlt}}. Hier in 2 Minuten erledigen: {{portal_link}}",
      };
    case "ohne_ausweis":
      return {
        subject: "Nur noch ein Schritt bis zum Start bei {{firma}}",
        body: "Hallo {{vorname}},\n\nIhr Vertrag ist unterschrieben. Es fehlt nur noch {{was_fehlt}} – einfach mit der Handykamera aufnehmen.\n\nHier geht es direkt weiter:\n{{portal_link}}\n\nViele Grüße\nIhr Team von {{firma}}",
        sms: "{{firma}}: Hallo {{vorname}}, es fehlt nur noch {{was_fehlt}}. Einfach mit dem Handy aufnehmen: {{portal_link}}",
      };
    case "bereit":
      return {
        subject: "Ihre Unterlagen bei {{firma}} sind vollständig",
        body: "Hallo {{vorname}},\n\nVertrag und Ausweis sind bei uns angekommen. Es fehlt nur noch {{was_fehlt}} – wir melden uns, sobald Sie loslegen können.\n\nIhr Portal:\n{{portal_link}}\n\nViele Grüße\nIhr Team von {{firma}}",
        sms: "{{firma}}: Hallo {{vorname}}, Ihre Unterlagen sind vollständig. Wir schalten Sie in Kürze frei. Portal: {{portal_link}}",
      };
    case "ohne_auftrag":
      return {
        subject: "Ihr erster Auftrag bei {{firma}} wartet",
        body: "Hallo {{vorname}},\n\nSie sind freigeschaltet. Es fehlt nur noch {{was_fehlt}}.\n\nHier geht es direkt zu Ihren Aufträgen:\n{{portal_link}}\n\nViele Grüße\nIhr Team von {{firma}}",
        sms: "{{firma}}: Hallo {{vorname}}, Sie sind freigeschaltet! Jetzt ersten Auftrag starten: {{portal_link}}",
      };
  }
}

/** Wohin der {{portal_link}} je Filter führt. */
export function reminderPortalPath(stage: StuckStage): string {
  return stage === "ohne_auftrag" ? "/tasks" : "/login";
}

export type ChannelBlock =
  | "keine_adresse" | "abgemeldet_oder_unzustellbar" | "kein_absender"
  | "keine_nummer" | "sms_aus" | "sms_abgemeldet";

export interface ReminderPerson {
  userId: string;
  applicationId: string | null;
  tenantId: string;
  stage: StuckStage;
  firstName: string;
  lastName: string;
  company: string;
  email: string | null;
  phone: string | null;
  portalLink: string;
  missing: string;
  /** null = Kanal möglich, sonst der Grund, warum nicht. */
  mailBlock: ChannelBlock | null;
  smsBlock: ChannelBlock | null;
  /** In den letzten 24 Stunden schon über die Zentrale angeschrieben. */
  recentlyReminded: boolean;
}

export interface ReminderChannels { mail: boolean; sms: boolean }

export function personGetsMail(p: ReminderPerson, c: ReminderChannels): boolean {
  return c.mail && !p.recentlyReminded && !p.mailBlock;
}
export function personGetsSms(p: ReminderPerson, c: ReminderChannels): boolean {
  return c.sms && !p.recentlyReminded && !p.smsBlock;
}

export interface ReminderSummary {
  /** Personen im Filter. */
  matched: number;
  /** Personen, die mindestens eine Nachricht bekommen. */
  recipients: number;
  emails: number;
  sms: number;
  recentlyReminded: number;
  /** Im Filter, aber über keinen gewählten Kanal erreichbar. */
  unreachable: number;
}

/** Exakt die Zahlen, die vor dem Versand angezeigt werden – dieselbe Regel entscheidet beim Versand. */
export function summarizeReminderAudience(people: ReminderPerson[], c: ReminderChannels): ReminderSummary {
  const s: ReminderSummary = { matched: people.length, recipients: 0, emails: 0, sms: 0, recentlyReminded: 0, unreachable: 0 };
  for (const p of people) {
    if (p.recentlyReminded) { s.recentlyReminded++; continue; }
    const mail = personGetsMail(p, c);
    const sms = personGetsSms(p, c);
    if (mail) s.emails++;
    if (sms) s.sms++;
    if (mail || sms) s.recipients++; else s.unreachable++;
  }
  return s;
}

export function reminderVarsFor(p: ReminderPerson): ReminderVars {
  return { vorname: p.firstName, nachname: p.lastName, firma: p.company, portal_link: p.portalLink, was_fehlt: p.missing };
}

/** SMS-Teile (Kosten): 160 Zeichen bzw. 153 je Teil; mit Sonderzeichen außerhalb GSM-7 nur 70/67. */
export function smsSegments(text: string): number {
  if (!text) return 0;
  const gsm = /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/.test(text);
  const [single, multi] = gsm ? [160, 153] : [70, 67];
  return text.length <= single ? 1 : Math.ceil(text.length / multi);
}
