import { EMPLOYMENT_TYPES, getStandardContractTemplate, resolveStandardTemplate, type EmploymentType } from "./contract-templates";

export function toEmploymentType(value: string | null | undefined): EmploymentType {
  const v = String(value ?? "").toLowerCase();
  return (EMPLOYMENT_TYPES as readonly string[]).includes(v) ? (v as EmploymentType) : "minijob";
}

/**
 * Lädt den einen Standardvertrag der Beschäftigungsart, der für alle Firmen gilt.
 * Ist nichts gespeichert oder die Abfrage scheitert, gilt der mitgelieferte Originaltext,
 * damit ein Bewerber nie vor einem leeren Vertrag steht.
 */
export async function loadStandardContractTemplate(client: unknown, employmentType: string | null | undefined): Promise<string> {
  const type = toEmploymentType(employmentType);
  try {
    const { data } = await (client as any)
      .from("standard_contracts").select("content").eq("employment_type", type).maybeSingle();
    return resolveStandardTemplate(data?.content as string | null | undefined, type);
  } catch {
    return getStandardContractTemplate(type);
  }
}
