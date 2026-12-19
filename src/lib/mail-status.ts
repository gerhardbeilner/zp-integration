export type MailTrack = { delivered_at?: string | null; opened_at?: string | null; open_count?: number | null; bounced_at?: string | null };
export type MailStatus = "bounced" | "opened" | "delivered" | "sent";
export function mailStatus(m: MailTrack): MailStatus {
  if (m.bounced_at) return "bounced";
  if (m.opened_at) return "opened";
  if (m.delivered_at) return "delivered";
  return "sent";
}

/** Klartext für einen protokollierten Versandfehler (email_send_log.error_message). */
export function mailFailureText(error: string | null | undefined): string {
  const e = String(error ?? "").trim();
  if (e.startsWith("no_sender")) return "Für diese Firma ist kein Absender hinterlegt (Einstellungen → E-Mail).";
  if (e.startsWith("no_resend_key")) return "Auf dem Server ist kein Resend-Schlüssel hinterlegt.";
  if (e.startsWith("send_failed")) {
    const detail = e.replace(/^send_failed:?\s*/, "");
    return detail ? `Der Mail-Dienst hat die Nachricht abgelehnt: ${detail}` : "Der Mail-Dienst hat die Nachricht abgelehnt.";
  }
  return e || "Unbekannter Fehler beim Versand.";
}

type FailRow = { recipient_email: string; error_message: string | null; created_at: string };
type LatestRow = { created_at: string };
/**
 * Ergänzt je Person den jüngsten Versandfehler, wenn danach keine Mail mehr erfolgreich rausging.
 * So steht in der Liste „Versand fehlgeschlagen" mit Grund statt stumm „keine Mail".
 */
export function latestMailFailures(
  people: Array<{ id: string; emails: string[] }>,
  latest: Record<string, LatestRow | undefined>,
  failures: FailRow[],
): Record<string, { failed_reason: string; created_at: string }> {
  const out: Record<string, { failed_reason: string; created_at: string }> = {};
  for (const p of people) {
    const emails = new Set(p.emails.map((x) => x.toLowerCase()));
    const newest = failures
      .filter((f) => emails.has(String(f.recipient_email).toLowerCase()))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!newest) continue;
    const ok = latest[p.id];
    if (ok && ok.created_at >= newest.created_at) continue;
    out[p.id] = { failed_reason: mailFailureText(newest.error_message), created_at: newest.created_at };
  }
  return out;
}
