/** Regeln für automatische Portal-Mails (Zugangsdaten, Freischaltung, Erinnerungen) – ohne Server-Abhängigkeiten. */

/** Kopie fürs Postfach: Das Passwort steht nur in der verschickten Mail, nie im gespeicherten Verlauf. */
export function redactPassword(text: string): string {
  return text.replace(/^(\s*Passwort:)[^\n]*$/gim, "$1 •••••• (steht nur in der versendeten E-Mail)");
}

/**
 * Schutz vor Doppelversand: derselbe Anlass mit demselben Inhalt geht nur einmal raus.
 * Ändert sich der Inhalt (z. B. neues Passwort nach erneuter Bewerbung), wird neu gesendet.
 */
export function portalMailKey(requestId: string, content: string): string {
  let h = 5381;
  for (let i = 0; i < content.length; i++) h = ((h << 5) + h + content.charCodeAt(i)) >>> 0;
  return `${requestId}-${h.toString(36)}`.slice(0, 250);
}
