// Zentrale fachliche Vorgaben für alle neuen und bearbeiteten Landingpages.
export const LANDING_APPLICATIONS_ENDPOINT =
  "https://portalmitarbeiter.com/api/public/applications";

export function withLandingConnectionDefaults<T extends {
  landing_domain: string;
  api_endpoint: string;
  portal_url: string;
  flow_type: string;
}>(branding: T): T {
  return {
    ...branding,
    api_endpoint: LANDING_APPLICATIONS_ENDPOINT,
    portal_url: branding.flow_type === "fast"
      ? landingPortalUrl(branding.landing_domain)
      : branding.portal_url,
  };
}

export function landingPortalUrl(landingDomain: string): string {
  const value = landingDomain.trim();
  if (!value) return "";

  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    return hostname ? `https://portal.${hostname}` : "";
  } catch {
    return "";
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Prüft die Pflichtangaben vor dem Speichern; Rückgabe = verständlicher Hinweis oder null. */
export function validateLandingBasics(input: {
  firmenname: string;
  email: string;
  landing_domain: string;
  tenant_id: string;
}): string | null {
  if (!input.firmenname.trim()) return "Bitte den Firmennamen eintragen.";
  const email = input.email.trim();
  if (!email) return "Bitte die Kontakt-E-Mail eintragen.";
  if (!EMAIL_RE.test(email)) return `„${email}“ ist keine E-Mail-Adresse. Beispiel: info@${input.landing_domain.trim() || "firma.de"}`;
  if (!input.landing_domain.trim()) return "Bitte die Landing-Domain eintragen.";
  const tenantId = input.tenant_id.trim();
  if (!tenantId) return "Bitte die Firma auswählen.";
  if (!UUID_RE.test(tenantId)) return "Die hinterlegte Firma ist ungültig. Bitte die Firma neu auswählen.";
  return null;
}

const SAVE_FIELD_LABELS: Record<string, string> = {
  tenant_id: "Firma",
  "branding.tenant_id": "Firma",
  "branding.email": "Kontakt-E-Mail",
  "branding.firmenname": "Firmenname",
  domain: "Landing-Domain",
  slug: "Interner Slug",
};

/** Übersetzt technische Prüf-Fehler des Servers in einen lesbaren Hinweis. */
export function landingSaveErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  try {
    const issues: unknown = JSON.parse(raw);
    if (Array.isArray(issues) && issues.length) {
      const fields = new Set<string>();
      for (const issue of issues) {
        const path = Array.isArray((issue as { path?: unknown }).path)
          ? ((issue as { path: unknown[] }).path).join(".")
          : "";
        fields.add(SAVE_FIELD_LABELS[path] ?? (path || "Eingabe"));
      }
      return `Bitte prüfen: ${[...fields].join(", ")}.`;
    }
  } catch {
    // kein Prüf-Fehler im JSON-Format
  }
  return raw || "Bitte erneut versuchen.";
}
