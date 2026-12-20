// Werte, die in HTML-Mailvorlagen eingesetzt werden. Namen und Adressen stammen aus dem
// öffentlichen Bewerbungsformular und dürfen weder Markup noch Links oder Buttons erzeugen.

const USER_KEYS = new Set(["first_name", "last_name", "full_name", "email"]);

export function escapeHtmlValue(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );
}

/** Zusätzlich zu HTML: keine Vorlagen-Klammern ({{cta:…}}) und keine automatisch verlinkbaren Adressen. */
function escapeUserValue(value: unknown): string {
  return escapeHtmlValue(String(value ?? "").replace(/[\r\n]+/g, " "))
    .replace(/\{/g, "&#123;")
    .replace(/\}/g, "&#125;")
    .replace(/:\/\//g, ":&#47;&#47;");
}

/** Variablen für den HTML-Teil einer Mail: alles maskiert, Formularangaben besonders streng. */
export function htmlSafeVars(vars: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) out[k] = USER_KEYS.has(k) ? escapeUserValue(v) : escapeHtmlValue(v);
  return out;
}

/** Variablen für den Betreff (reiner Text): keine Zeilenumbrüche. */
export function subjectSafeVars(vars: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) out[k] = String(v ?? "").replace(/[\r\n]+/g, " ");
  return out;
}
