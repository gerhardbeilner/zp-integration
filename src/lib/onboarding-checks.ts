export interface ContractReadinessInput {
  signedAt?: string | null;
  openedAt?: string | null;
  companySignatureUrl?: string | null;
  companyRegisterNumber?: string | null;
  companyRegisterCourt?: string | null;
  companyAddress?: string | null;
  companyCeoName?: string | null;
  generatedContent?: string | null;
  contractUpdatedAt?: string | null;
  templateUpdatedAt?: string | null;
}

export type ContractState = "signed" | "blocked" | "opened" | "ready";

export interface ProfileCompletenessInput {
  birth_date?: string | null;
  birth_place?: string | null;
  nationality?: string | null;
  phone?: string | null;
  street?: string | null;
  zip_code?: string | null;
  city?: string | null;
  employment_type?: string | null;
  employment_start_date?: string | null;
}

/** Prüft, ob alle Pflichtangaben für den Arbeitsvertrag im Profil vorliegen. */
export function isProfileCompleteForContract(p: ProfileCompletenessInput | null | undefined): boolean {
  if (!p) return false;
  return Boolean(
    p.birth_date?.trim() &&
      p.street?.trim() &&
      p.zip_code?.trim() &&
      p.city?.trim() &&
      p.employment_type?.trim() &&
      p.employment_start_date?.trim(),
  );
}

export interface ContractReadinessResult {
  state: ContractState;
  /** Gründe, warum der Vertrag dem Mitarbeiter nicht angezeigt werden darf */
  blockReasons: string[];
  /** Hinweis für Admins, wenn eine neuere Vorlage existiert */
  outdatedTemplate: boolean;
  /** Kurze Zusammenfassung für Listen/Badges */
  summary: string;
}

/** Findet unersetzte Platzhalter wie {{firma_hrb}} oder {company_name} im Vertragstext. */
export function findUnresolvedPlaceholders(content: string | null | undefined): string[] {
  if (!content) return [];
  const found = new Set<string>();
  const re = /\{\{?\s*([a-zA-Z0-9_äöüÄÖÜß-]+)\s*\}?\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    if (m[0]) found.add(m[0]);
  }
  return Array.from(found);
}

/**
 * Prüft, ob ein Vertrag dem Mitarbeiter angezeigt werden darf oder ob Pflichtangaben fehlen.
 * Unterschriebene Verträge gelten immer als "signed".
 */
export function evaluateContractReadiness(input: ContractReadinessInput): ContractReadinessResult {
  if (input.signedAt) {
    return {
      state: "signed",
      blockReasons: [],
      outdatedTemplate: false,
      summary: "Unterschrieben",
    };
  }

  const blockReasons: string[] = [];
  if (!input.companySignatureUrl?.trim()) {
    blockReasons.push("Arbeitgeber-Unterschrift fehlt");
  }
  if (!input.companyRegisterNumber?.trim() && !input.companyRegisterCourt?.trim()) {
    blockReasons.push("Handelsregister-Nummer / Registergericht fehlt");
  }
  if (!input.companyAddress?.trim()) {
    blockReasons.push("Firmenadresse fehlt");
  }
  if (!input.companyCeoName?.trim()) {
    blockReasons.push("Geschäftsführer fehlt");
  }

  const unresolved = findUnresolvedPlaceholders(input.generatedContent);
  if (unresolved.length > 0) {
    blockReasons.push(`Unersetzte Platzhalter: ${unresolved.slice(0, 3).join(", ")}`);
  }

  const outdatedTemplate = Boolean(
    input.contractUpdatedAt &&
      input.templateUpdatedAt &&
      new Date(input.templateUpdatedAt).getTime() > new Date(input.contractUpdatedAt).getTime() + 1000,
  );
  if (outdatedTemplate) {
    blockReasons.push("Alte Vertragsversion (Vorlage wurde aktualisiert)");
  }

  if (blockReasons.length > 0) {
    return {
      state: "blocked",
      blockReasons,
      outdatedTemplate,
      summary: `Vertrag blockiert: ${blockReasons[0]}`,
    };
  }

  if (input.openedAt) {
    const d = new Date(input.openedAt);
    const dateLabel = Number.isNaN(d.getTime())
      ? ""
      : ` am ${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}.`;
    return {
      state: "opened",
      blockReasons: [],
      outdatedTemplate: false,
      summary: `Geöffnet${dateLabel}, nicht unterschrieben`,
    };
  }

  return {
    state: "ready",
    blockReasons: [],
    outdatedTemplate: false,
    summary: "Vertrag bereit, nicht geöffnet",
  };
}

export const DEFAULT_WELCOME_CHAT_TEMPLATE = `Hallo {vorname},

herzlich willkommen bei {firma} – schön, dass Sie dabei sind!
Ich bin {teamleiter}, Ihr persönlicher Ansprechpartner, und begleite Sie bei den ersten Schritten.

Damit wir Sie freischalten und Ihnen die ersten Aufträge geben können, fehlen nur noch zwei Schritte (ca. 5 Minuten):

1. Arbeitsvertrag prüfen und digital unterschreiben
2. Identität mit Ihrem Ausweis bestätigen

Danach prüfen wir Ihre Angaben, meist am selben Werktag, und schalten Sie frei.

Bei Fragen schreiben Sie mir einfach hier im Chat.

Viele Grüße
{teamleiter} · {firma}`;

export function renderWelcomeChatMessage(opts: {
  template?: string | null;
  firstName?: string | null;
  companyName?: string | null;
  teamLeaderName?: string | null;
  link?: string | null;
}): string {
  const tpl = opts.template?.trim() || DEFAULT_WELCOME_CHAT_TEMPLATE;
  return tpl
    .replace(/\{vorname\}/g, opts.firstName?.trim() || "willkommen")
    .replace(/\{firma\}/g, opts.companyName?.trim() || "unserem Unternehmen")
    .replace(/\{teamleiter\}/g, opts.teamLeaderName?.trim() || "Ihr Teamleiter")
    .replace(/\{link\}/g, opts.link?.trim() || "/contract");
}

export function renderFaqText(
  text: string,
  opts: { companyName?: string | null; teamLeaderName?: string | null },
): string {
  return text
    .replace(/\{firma\}/g, opts.companyName?.trim() || "unserem Unternehmen")
    .replace(/\{teamleiter\}/g, opts.teamLeaderName?.trim() || "Ihr Teamleiter");
}

export interface OnboardingFaqItem {
  id?: string;
  tenant_id?: string | null;
  question: string;
  answer: string;
  sort_order: number;
  is_active?: boolean;
}

export const DEFAULT_ONBOARDING_FAQS: OnboardingFaqItem[] = [
  {
    sort_order: 1,
    question: "Wie läuft der Start bei {firma} ab?",
    answer:
      "In drei klaren Schritten: 1. Sie prüfen und unterschreiben Ihren Arbeitsvertrag digital. 2. Sie bestätigen Ihre Identität mit Ihrem Ausweis. 3. Wir prüfen Ihre Unterlagen meist noch am selben Werktag und schalten Sie für Ihre ersten Aufträge frei.",
  },
  {
    sort_order: 2,
    question: "Wann geht es los und wann kommt das erste Geld?",
    answer:
      "Nach der Freigabe erhalten Sie Ihre ersten Aufträge ab Ihrem vereinbarten Startdatum. Jeder abgeschlossene Auftrag wird Ihrem Guthaben gutgeschrieben und monatlich auf Ihr angegebenes Bankkonto überwiesen.",
  },
  {
    sort_order: 3,
    question: "Entstehen mir irgendwelche Kosten?",
    answer:
      "Nein. Die Registrierung, der Arbeitsvertrag und die Zusammenarbeit sind für Sie vollständig kostenlos. Sie müssen weder etwas kaufen noch in Vorleistung gehen.",
  },
  {
    sort_order: 4,
    question: "Warum benötigen Sie meinen Personalausweis?",
    answer:
      "Als Arbeitgeber sind wir gesetzlich verpflichtet, die Identität neuer Mitarbeiter vor Arbeitsbeginn zu prüfen (u. a. für Sozialversicherung, Lohnsteuer und Nachweispflichten). Ihr Ausweis wird ausschließlich dafür verwendet und niemals an Dritte weitergegeben.",
  },
  {
    sort_order: 5,
    question: "Kann ich wieder kündigen?",
    answer:
      "Ja. Es gelten die gesetzlichen bzw. im Arbeitsvertrag festgehaltenen Kündigungsfristen. Sie gehen keine versteckte Bindung ein.",
  },
  {
    sort_order: 6,
    question: "Was passiert mit meinen persönlichen Daten?",
    answer:
      "Ihre Daten werden verschlüsselt übertragen, DSGVO-konform gespeichert und ausschließlich für das Arbeitsverhältnis genutzt. Nur unsere Personalabteilung hat Zugriff. Nach Ablauf der gesetzlichen Aufbewahrungsfristen werden die Daten gelöscht.",
  },
  {
    sort_order: 7,
    question: "An wen kann ich mich bei Fragen wenden?",
    answer:
      "Ihr persönlicher Ansprechpartner {teamleiter} hilft Ihnen jederzeit direkt hier im Chat weiter.",
  },
];
/** Stichtag: nur Firmen, die ab diesem Tag angelegt wurden, bekommen Warnungen zu fehlenden Vertragsdaten. */
export const CONTRACT_DATA_WARN_SINCE = "2026-12-07T00:00:00Z";

/** Alte Firmen (Datenreste) werden bei Vertragsdaten-Warnungen ausgenommen. */
export function isNewCompanyForContractWarnings(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false;
  return new Date(createdAt).getTime() >= new Date(CONTRACT_DATA_WARN_SINCE).getTime();
}
