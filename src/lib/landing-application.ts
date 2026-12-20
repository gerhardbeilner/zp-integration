// Vier-Felder-Schnittstelle für externe Landing Pages: tenant_id, name, email, phone.
// Rein und ohne Datenbank – getestet in src/test/landing-application.test.ts.

/** Externe Seiten senden „name“; bestehende Themes senden „full_name“. Beides wird akzeptiert. */
export function normalizeApplicationPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o = { ...(raw as Record<string, unknown>) };
  const full = typeof o["full_name"] === "string" ? o["full_name"].trim() : "";
  if (!full) {
    const name = typeof o["name"] === "string" ? o["name"].trim() : "";
    const joined = [o["first_name"], o["last_name"]].filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()).join(" ");
    const picked = name || joined;
    if (picked) o["full_name"] = picked;
  }
  delete o["name"];
  if (typeof o["email"] === "string") o["email"] = o["email"].trim().toLowerCase();
  return o;
}

/**
 * Direkt-Login nach der Bewerbung: Einmal-Code im URL-Fragment (#direct=…). Das Fragment wird
 * nie an Server gesendet und taucht in keinem Zugriffslog auf; das Passwort steht nie in einer URL.
 */
export function buildDirectLoginUrl(loginUrl: string, tokenHash: string | null | undefined): string {
  const base = loginUrl.split("#")[0] ?? loginUrl;
  const t = (tokenHash ?? "").trim();
  return t ? `${base}#direct=${encodeURIComponent(t)}` : base;
}

export function readDirectLoginToken(hash: string): string | null {
  const m = /(?:^#|&)direct=([^&]+)/.exec(hash);
  if (!m?.[1]) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/**
 * Was eine externe Landing Page zurückbekommt. Passwort und login_url bleiben für bestehende Seiten erhalten.
 * Zugangsdaten gibt es nur für eine Bewerbung, die diese Anfrage selbst angelegt hat – wird ein Konto für
 * eine frühere Bewerbung nachgeholt, gehen sie ausschließlich an deren Postfach.
 */
export function publicPortalAccess(
  access: { email: string; password: string; login_url: string } | null,
  tokenHash: string | null,
  createdByThisRequest: boolean,
): { email: string; password: string; login_url: string; direct_login_url: string } | null {
  if (!access || !createdByThisRequest) return null;
  return { ...access, direct_login_url: buildDirectLoginUrl(access.login_url, tokenHash) };
}

/** Bewerbungen brauchen eine Handynummer, weil die Zugangsdaten per SMS verschickt werden. */
export function hasUsablePhone(phone: string | null | undefined): boolean {
  return (phone ?? "").replace(/\D/g, "").length >= 7;
}

/** Startwert für neue Portal-Konten; muss ein gültiger Wert des Datenbank-Typs onboarding_status sein. */
export const INITIAL_ONBOARDING_STATUS: import("@/integrations/supabase/types").Database["public"]["Enums"]["onboarding_status"] = "nicht_gestartet";

/**
 * Ein Konto wird bei einer neuen Bewerbung angelegt – und nachgeholt, wenn eine frühere
 * Bewerbung derselben Adresse ohne Konto geblieben ist. Testbewerbungen bekommen nie eines.
 */
export function shouldCreatePortalAccount(input: { isNew: boolean; existingUserId: string | null | undefined; isTest: boolean; hasTenant: boolean }): boolean {
  if (input.isTest || !input.hasTenant) return false;
  return input.isNew || !input.existingUserId;
}

/**
 * Testbewerbung nur bei ausdrücklichem "ja" (true, "true", "1"). Alles andere – auch der Text "false" –
 * ist eine echte Bewerbung, damit kein echter Bewerber versehentlich ohne Mail/SMS bleibt.
 */
export function isTestFlag(value: unknown): boolean {
  return value === true || value === 1 || value === "true" || value === "1";
}
