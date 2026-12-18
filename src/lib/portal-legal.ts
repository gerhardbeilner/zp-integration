export interface LegalCompany {
  id: string;
  name: string;
  company_address: string | null;
  company_city: string | null;
  company_ceo_name: string | null;
  company_email: string | null;
  company_phone: string | null;
  company_register_court: string | null;
  company_register_number: string | null;
  privacy_html: string | null;
  imprint_text: string | null;
}

export function missingImprintFields(company: Partial<LegalCompany>): string[] {
  return [
    !company.name?.trim() && "Firmenname",
    !company.company_address?.trim() && "Anschrift",
    !company.company_ceo_name?.trim() && "Vertretungsberechtigte Person",
    !company.company_email?.trim() && "Kontakt-E-Mail",
    !company.company_phone?.trim() && "Telefon",
    !company.company_register_court?.trim() && "Registergericht",
    !company.company_register_number?.trim() && "Registernummer",
  ].filter((value): value is string => typeof value === "string");
}

export function legalHref(page: "datenschutz" | "impressum", tenantId?: string | null): string {
  return `/${page}${tenantId ? `?t=${encodeURIComponent(tenantId)}` : ""}`;
}