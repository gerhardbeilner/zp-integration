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
