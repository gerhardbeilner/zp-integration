/**
 * SMS-Versand über Twilio mit dem Firmennamen als Absender (alphanumerisch, max. 11 Zeichen).
 * Zugang: TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN (Server-Umgebung), optional TWILIO_FROM. Jede SMS landet in sms_outbound.
 */
import { normalizePhone, toSenderId } from "./portal-reminders";
import { replyHint } from "./sms-inbound";

export interface CompanySmsInput {
  tenantId: string | null;
  userId?: string | null;
  applicationId?: string | null;
  phone: string | null | undefined;
  text: string;
  kind: string;
  /** Absender-Nummer statt Firmenname (z. B. Antwort über die Empfangsnummer). */
  fromOverride?: string | null;
}

export type CompanySmsResult = { status: "sent" | "failed" | "skipped"; reason?: string };

export async function sendCompanySms(sb: any, input: CompanySmsInput): Promise<CompanySmsResult> {
  const to = normalizePhone(input.phone);
  if (!to) return { status: "skipped", reason: "no_valid_phone" };
  if (!input.tenantId) return { status: "skipped", reason: "no_tenant" };

  const { data: tenant } = await sb
    .from("tenants")
    .select("name, sms_enabled, sms_sender_name, sms_reply_number")
    .eq("id", input.tenantId)
    .maybeSingle();
  if (!tenant?.sms_enabled) return { status: "skipped", reason: "sms_disabled" };

  const { data: optout } = await sb.from("sms_optout").select("phone").eq("phone", to).maybeSingle();
  const sender = input.fromOverride || toSenderId(tenant.sms_sender_name || tenant.name);
  const text = input.fromOverride ? input.text : input.text + replyHint(tenant.sms_reply_number);
  const log = async (status: CompanySmsResult["status"], provider_response: string | null) => {
    try {
      await sb.from("sms_outbound").insert({
        tenant_id: input.tenantId, user_id: input.userId ?? null, application_id: input.applicationId ?? null,
        to_number: to, sender, body: text, kind: input.kind, status, provider_response,
      });
    } catch (e) { console.warn("[sms] log failed", e); }
  };
  if (optout) { await log("skipped", "opted_out"); return { status: "skipped", reason: "opted_out" }; }

  const sid = (process.env["TWILIO_ACCOUNT_SID"] ?? "").trim();
  const token = (process.env["TWILIO_AUTH_TOKEN"] ?? "").trim();
  if (!sid || !token) { await log("skipped", "TWILIO credentials missing"); return { status: "skipped", reason: "api_key_missing" }; }
  const from = sender || (process.env["TWILIO_FROM"] ?? "").trim();

  try {
    const res = await fetch(buildTwilioUrl(sid), {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: buildTwilioBody(to, from, text),
    });
    const body = await res.text();
    await log(res.ok ? "sent" : "failed", `twilio ${res.status} ${body.slice(0, 400)}`);
    return res.ok ? { status: "sent" } : { status: "failed", reason: `twilio_${res.status}` };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await log("failed", msg.slice(0, 400));
    return { status: "failed", reason: "network" };
  }
}

export function buildTwilioUrl(sid: string): string {
  return `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
}

export function buildTwilioBody(to: string, from: string, text: string): string {
  return new URLSearchParams({ To: to, From: from, Body: text }).toString();
}
