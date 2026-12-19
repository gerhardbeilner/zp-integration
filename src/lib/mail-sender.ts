/** Regeln für den Mail-Absender einer Firma (ohne Server-Abhängigkeiten, auch im Browser nutzbar). */

type SenderRow = { sender_email?: string | null } | null | undefined;

/** Eine Firma kann Mails senden, sobald eine Absender-Adresse hinterlegt ist. */
export function hasMailSender(row: SenderRow): boolean {
  return Boolean(row?.sender_email?.trim());
}

export function normalizeSenderDomain(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^(www|portal)\./, "");
}

/** Die Absender-Adresse muss zur Domain der Firma gehören (auch Subdomains wie mail.firma.de). */
export function senderMatchesDomains(email: string, domains: Array<string | null | undefined>): boolean {
  const mailDomain = email.trim().toLowerCase().split("@")[1];
  if (!mailDomain) return false;
  return domains
    .map(normalizeSenderDomain)
    .filter(Boolean)
    .some((d) => mailDomain === d || mailDomain.endsWith(`.${d}`));
}

export type SenderSettings = { tenant_id?: string | null; sender_email?: string | null; sender_name?: string | null } | null | undefined;
export type SenderTenant = {
  id?: string | null; name?: string | null; domain?: string | null; primary_domain?: string | null; company_email?: string | null;
} | null | undefined;
/** Woher der Absender stammt: eigens eingetragen, Kontakt-E-Mail der Firma oder info@ der Firmen-Domain. */
export type SenderSource = "eigener" | "firma" | "standard";
export type ResolvedSender = { email: string; name: string | null; source: SenderSource };

/**
 * Absender einer Firma ohne Pflicht-Eingabe: eigens eingetragene Adresse, sonst die Kontakt-E-Mail der Firma
 * (nur wenn sie zur Firmen-Domain gehört – fremde Adressen lehnt der Mail-Dienst ab), sonst info@<Firmen-Domain>.
 */
export function resolveMailSender(settings: SenderSettings, tenant: SenderTenant): ResolvedSender | null {
  const name = settings?.sender_name?.trim() || tenant?.name?.trim() || null;
  const own = settings?.sender_email?.trim().toLowerCase();
  if (own) return { email: own, name, source: "eigener" };
  const domains = [tenant?.primary_domain, tenant?.domain];
  const company = tenant?.company_email?.trim().toLowerCase();
  if (company && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(company) && senderMatchesDomains(company, domains)) {
    return { email: company, name, source: "firma" };
  }
  const domain = domains.map(normalizeSenderDomain).find((d) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d));
  return domain ? { email: `info@${domain}`, name, source: "standard" } : null;
}

/**
 * Ergänzt die gespeicherten Absender-Zeilen um jede Firma ohne eigenen Eintrag bzw. ohne Adresse.
 * Zeilen ohne Firma (Lead-Topf) bleiben unverändert.
 */
export function withResolvedSenders<S extends { tenant_id?: string | null; sender_email?: string | null; sender_name?: string | null }>(
  settings: S[] | null | undefined,
  tenants: Array<NonNullable<SenderTenant>> | null | undefined,
): Array<S & { tenant_id: string | null; sender_email: string | null; sender_name: string | null }> {
  const rows = settings ?? [];
  const tenantBy = new Map((tenants ?? []).filter((t) => t.id).map((t) => [String(t.id), t]));
  const seen = new Set<string>();
  const out = rows.map((row) => {
    const id = row.tenant_id ? String(row.tenant_id) : null;
    if (id) seen.add(id);
    const r = id ? resolveMailSender(row, tenantBy.get(id)) : null;
    return { ...row, tenant_id: id, sender_email: r?.email ?? row.sender_email?.trim() ?? null, sender_name: r?.name ?? row.sender_name ?? null };
  });
  for (const [id, t] of tenantBy) {
    if (seen.has(id)) continue;
    const r = resolveMailSender(null, t);
    if (r) out.push({ tenant_id: id, sender_email: r.email, sender_name: r.name } as S & { tenant_id: string; sender_email: string; sender_name: string | null });
  }
  return out;
}

/** Spalten der Firma, die für den Absender gebraucht werden. */
export const SENDER_TENANT_COLUMNS = "id, name, domain, primary_domain, company_email";
