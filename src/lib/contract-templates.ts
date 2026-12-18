import minijob from "./contract-templates/minijob.txt?raw";
import teilzeit from "./contract-templates/teilzeit.txt?raw";
import vollzeit from "./contract-templates/vollzeit.txt?raw";

export const EMPLOYMENT_TYPES = ["minijob", "teilzeit", "vollzeit"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

const STANDARD_TEMPLATES: Record<EmploymentType, string> = { minijob, teilzeit, vollzeit };

/** Standardvorlage mit Platzhaltern für die angegebene Beschäftigungsart. */
export function getStandardContractTemplate(employmentType: string): string {
  return STANDARD_TEMPLATES[employmentType as EmploymentType] ?? STANDARD_TEMPLATES.minijob;
}

/** Titel-Vorschlag für automatisch angelegte Vorlagen. */
export function standardContractTitle(employmentType: string): string {
  const label =
    employmentType === "minijob" ? "Minijob"
    : employmentType === "teilzeit" ? "Teilzeit"
    : employmentType === "vollzeit" ? "Vollzeit"
    : employmentType;
  return `Arbeitsvertrag ${label} (Standard)`;
}
/** Platzhalter, die ein Standardvertrag verwenden darf, mit der Erklärung für den Editor. */
export const CONTRACT_PLACEHOLDERS: { key: string; label: string }[] = [
  { key: "company_name", label: "Firmenname" },
  { key: "company_address", label: "Anschrift der Firma" },
  { key: "company_city", label: "Ort der Firma" },
  { key: "company_ceo_name", label: "Geschäftsführer" },
  { key: "first_name", label: "Vorname" },
  { key: "last_name", label: "Nachname" },
  { key: "address", label: "Anschrift des Mitarbeiters" },
  { key: "city", label: "Ort des Mitarbeiters" },
  { key: "start_date", label: "Arbeitsbeginn" },
  { key: "weekly_hours", label: "Wochenstunden" },
  { key: "monthly_salary", label: "Monatsgehalt" },
  { key: "employment_type", label: "Vertragsart" },
  { key: "date", label: "Heutiges Datum" },
];

const REQUIRED_PLACEHOLDERS = ["company_name", "first_name", "last_name"];
const KNOWN_PLACEHOLDERS = new Set(CONTRACT_PLACEHOLDERS.map((p) => p.key));

/** Der im Portal gespeicherte Standardtext gilt; ohne gespeicherten Text der mitgelieferte Originaltext. */
export function resolveStandardTemplate(stored: string | null | undefined, employmentType: string): string {
  return stored && stored.trim() ? stored : getStandardContractTemplate(employmentType);
}

/**
 * Prüft einen Standardvertrag vor dem Speichern. Ohne Firma und Namen wäre der Vertrag
 * für jede Firma gleich, und ein vertippter Platzhalter stünde wörtlich im Vertrag.
 */
export function checkStandardContract(content: string): string[] {
  const issues: string[] = [];
  if (!content.trim()) return ["Der Vertragstext ist leer."];
  const used = new Set<string>();
  const unknown = new Set<string>();
  for (const match of content.matchAll(/\{\{([^{}]*)\}\}/g)) {
    const key = (match[1] ?? "").trim();
    if (KNOWN_PLACEHOLDERS.has(key)) used.add(key);
    else unknown.add(match[0]);
  }
  for (const key of REQUIRED_PLACEHOLDERS) {
    if (!used.has(key)) issues.push(`Der Platzhalter {{${key}}} fehlt.`);
  }
  for (const raw of unknown) issues.push(`Unbekannter Platzhalter: ${raw}`);
  if (/\{\{|\}\}/.test(content.replace(/\{\{[^{}]*\}\}/g, ""))) {
    issues.push("Ein Platzhalter ist nicht vollständig geschrieben ({{ oder }} ohne Gegenstück).");
  }
  return issues;
}
