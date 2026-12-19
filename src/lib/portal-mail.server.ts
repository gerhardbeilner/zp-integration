import { portalMailKey, redactPassword } from "./portal-mail";

export type PortalMailResult = { ok: boolean; reason?: string };

/**
 * Schickt eine automatische Portal-Mail über Resend: Absender ist die Adresse der Firma
 * (Einstellungen → E-Mail), Layout aus mail-template, Kopie im Postfach für den Zustell-Status.
 * `reason` ist ein kurzer Code ohne Anbieter-Details, weil er bis zur Bewerbungsseite durchgereicht wird.
 */
export async function sendPortalMail(input: {
  to: string;
  fullName: string;
  tenantId: string;
  applicationId?: string | null;
  link: string;
  subject: string;
  headline: string;
  intro: string;
  buttonLabel: string;
  requestId: string;
}): Promise<PortalMailResult> {
  // Jeder Fehlschlag landet im Mail-Protokoll, damit der Admin den Grund sieht statt nur „keine Mail".
  let logFailure = async (_reason: string, _detail?: string) => {};
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    logFailure = async (reason, detail) => {
      try {
        const { error } = await db.from("email_send_log").insert({
          message_id: `portal-mail:${input.requestId}:${Date.now()}`,
          tenant_id: input.tenantId, template_name: "portal_mail",
          recipient_email: input.to.trim().toLowerCase(), status: "failed",
          error_message: (detail ? `${reason}: ${detail}` : reason).slice(0, 1000),
          metadata: { source: "portal_mail", request_id: input.requestId, application_id: input.applicationId ?? null, subject: input.subject },
        });
        if (error) console.warn("[portal-mail] failure_log_failed", input.requestId, error.message);
      } catch (e) {
        console.warn("[portal-mail] failure_log_failed", input.requestId, e instanceof Error ? e.message : String(e));
      }
    };
    const { loadResendConfig, loadSignature, sendViaResend, fromHeader } = await import("./lead-mailing.server");
    const { loadTenantSender } = await import("./mail-sender.server");
    const sender = await loadTenantSender(db, input.tenantId);
    if (!sender) { await logFailure("no_sender"); return { ok: false, reason: "no_sender" }; }
    const senderEmail = sender.email;
    const { apiKey } = await loadResendConfig();
    if (!apiKey) { await logFailure("no_resend_key"); return { ok: false, reason: "no_resend_key" }; }

    const to = input.to.trim().toLowerCase();
    let providerId = "";
    try {
      const r = await sendViaResend({
        apiKey, from: fromHeader(sender.name, senderEmail), to,
        subject: input.subject, text: input.intro, replyTo: senderEmail, kind: "employee",
        headline: input.headline, button: { label: input.buttonLabel, url: input.link },
        signature: await loadSignature(input.tenantId, senderEmail),
        idempotencyKey: portalMailKey(input.requestId, `${input.subject}\n${input.intro}\n${input.link}`),
      });
      providerId = r.id;
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      console.warn("[portal-mail] send_failed", input.requestId, detail);
      await logFailure("send_failed", detail);
      return { ok: false, reason: "send_failed" };
    }

    // Kopie im Postfach: erst damit lassen sich „zugestellt / geöffnet / unzustellbar" zuordnen.
    try {
      const exists = providerId
        ? (await db.from("lead_messages").select("id").eq("provider_id", providerId).limit(1)).data?.length
        : 0;
      if (!exists) {
        const { error } = await db.from("lead_messages").insert({
          application_id: input.applicationId ?? null, tenant_id: input.tenantId, direction: "out",
          from_email: senderEmail, to_email: to, peer_email: to, kind: "employee",
          subject: input.subject, body_text: redactPassword(`${input.headline}\n\n${input.intro}`),
          provider_id: providerId || null, handled: true,
        });
        if (error) console.warn("[portal-mail] log_failed", input.requestId, error.message);
      }
    } catch (e) {
      console.warn("[portal-mail] log_failed", input.requestId, e instanceof Error ? e.message : String(e));
    }
    return { ok: true };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.warn("[portal-mail] failed", input.requestId, detail);
    await logFailure("send_failed", detail);
    return { ok: false, reason: "send_failed" };
  }
}
