// Bausteine für "Passwort vergessen": Antwort an die Anmeldeseite und Kopie im Postfach.

/** Antwort, wenn der Versand unabhängig vom Konto gar nicht möglich ist (Sperre, fehlender Absender …). */
export const RESET_UNAVAILABLE = { ok: false, reason: "mail_unavailable" } as const;

/**
 * Eintrag für das Postfach (lead_messages). Der Rücksetz-Link wird bewusst NICHT
 * gespeichert: Er ist ein Zugang zum Konto und gehört nur in die Mail selbst.
 */
export function resetMailboxRow(input: {
  tenantId: string | null;
  senderEmail: string;
  recipient: string;
  subject: string;
  profileId?: string | null;
  providerId?: string | null;
}) {
  const to = input.recipient.trim().toLowerCase();
  return {
    tenant_id: input.tenantId,
    profile_id: input.profileId ?? null,
    direction: "out",
    from_email: input.senderEmail,
    to_email: to,
    peer_email: to,
    kind: "employee",
    subject: input.subject,
    body_text: "Passwort zurücksetzen\n\nAutomatische Mail nach „Passwort vergessen“ auf der Anmeldeseite. Der persönliche Link zum Zurücksetzen wird aus Sicherheitsgründen hier nicht angezeigt.",
    provider_id: input.providerId || null,
    handled: true,
  };
}
