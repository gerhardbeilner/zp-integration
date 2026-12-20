// Sichere Vergleiche und Protokolle für E-Mail-Adressen. Rein, ohne Datenbank.

/** `%`, `_` und `\` wörtlich nehmen, damit eine Adresse nie als Suchmuster wirkt. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Filter für PostgREST `.or()`: Spalte entspricht (ohne Groß-/Kleinschreibung) genau einem der Werte. */
export function orIlikeExact(column: string, values: string[]): string {
  return values
    .map((v) => `${column}.ilike."${escapeLike(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
    .join(",");
}

/** Für Server-Protokolle: nie die volle Adresse, nur die ersten zwei Zeichen und die Domain. */
export function maskEmail(email: string | null | undefined): string {
  const e = String(email ?? "").trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 1) return e ? "***" : "";
  return `${e.slice(0, Math.min(2, at))}***${e.slice(at)}`;
}
