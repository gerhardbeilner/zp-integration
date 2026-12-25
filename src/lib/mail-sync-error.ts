/** Never display an upstream HTML error page (including its IPs) in the mailbox. */
export function mailSyncError(message: unknown): string {
  const text = message instanceof Error ? message.message : String(message ?? "");
  if (/<\s*(?:!doctype|html|head|body|div|script|span|!--)/i.test(text)) {
    const code = text.match(/\b(502|503|504)\b/)?.[1];
    return `Der E-Mail-Abruf konnte wegen eines Verbindungsfehlers${code ? ` (${code})` : ""} nicht abgeschlossen werden. Bitte erneut abrufen. Bei wiederholtem Fehler muss die Serververbindung geprüft werden.`;
  }
  return text.trim().slice(0, 300) || "E-Mail-Abruf fehlgeschlagen. Bitte erneut abrufen.";
}