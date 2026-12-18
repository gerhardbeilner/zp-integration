import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isOptOutMessage, phoneTail } from "@/lib/sms-inbound";
import { normalizePhone } from "@/lib/portal-reminders";

const twiml = (status = 200) =>
  new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { status, headers: { "Content-Type": "text/xml" } });

const Payload = z.object({
  MessageSid: z.string().min(10).max(64),
  From: z.string().min(3).max(32),
  To: z.string().min(3).max(32),
  Body: z.string().max(1600).default(""),
});

/** Öffentliche Adresse, die Twilio aufgerufen hat (hinter nginx). */
function publicUrl(request: Request): string {
  const configured = (process.env["TWILIO_WEBHOOK_URL"] ?? "").trim();
  if (configured) return configured;
  const u = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? u.host;
  return `${proto}://${host}${u.pathname}${u.search}`;
}

/** Eingehende SMS von Twilio: Signatur prüfen, Person zuordnen, STOP = Abmeldung. */
export const Route = createFileRoute("/api/public/twilio-sms-inbound")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = (process.env["TWILIO_AUTH_TOKEN"] ?? "").trim();
        const form = await request.formData();
        const params: Record<string, string> = {};
        form.forEach((v, k) => { if (typeof v === "string") params[k] = v; });
        const { verifyTwilioSignature } = await import("@/lib/sms-inbound.server");
        if (!verifyTwilioSignature(token, publicUrl(request), params, request.headers.get("x-twilio-signature"))) {
          return new Response("Forbidden", { status: 403 });
        }
        const parsed = Payload.safeParse(params);
        if (!parsed.success) return twiml(400);
        const { MessageSid, From, To, Body } = parsed.data;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const sb = supabaseAdmin as any;
        const from = normalizePhone(From) ?? From;
        const tail = phoneTail(From);

        let tenantId: string | null = null, userId: string | null = null, applicationId: string | null = null;
        const toTail = phoneTail(To);
        if (toTail) {
          const { data: t } = await sb.from("tenants").select("id").ilike("sms_reply_number", `%${toTail}`).limit(1).maybeSingle();
          tenantId = t?.id ?? null;
        }
        if (tail) {
          const { data: prof } = await sb.from("profiles").select("user_id, tenant_id, application_id")
            .ilike("phone", `%${tail}`).order("created_at", { ascending: false }).limit(1).maybeSingle();
          if (prof) { userId = prof.user_id; applicationId = prof.application_id ?? null; tenantId ??= prof.tenant_id ?? null; }
          if (!applicationId) {
            const { data: app } = await sb.from("applications").select("id, tenant_id, user_id")
              .ilike("phone", `%${tail}`).order("created_at", { ascending: false }).limit(1).maybeSingle();
            if (app) { applicationId = app.id; userId ??= app.user_id ?? null; tenantId ??= app.tenant_id ?? null; }
          }
        }

        const optout = isOptOutMessage(Body);
        const { error } = await sb.from("sms_inbound").insert({
          tenant_id: tenantId, user_id: userId, application_id: applicationId,
          from_number: from, to_number: To, body: Body, provider_sid: MessageSid, is_optout: optout,
        });
        if (error && error.code !== "23505") { console.error("[sms-inbound] insert failed", error.message); return twiml(500); }
        if (optout && normalizePhone(From)) {
          await sb.from("sms_optout").upsert({ phone: normalizePhone(From) }, { onConflict: "phone", ignoreDuplicates: true });
        }
        return twiml();
      },
    },
  },
});
