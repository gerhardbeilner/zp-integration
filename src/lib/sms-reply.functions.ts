import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Admin antwortet auf eine eingehende SMS über die Empfangsnummer der Firma. */
export const sendSmsReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ inboundId: z.string().uuid(), text: z.string().trim().min(1).max(600) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await (context.supabase as any).rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!ok) throw new Error("Nur für Administratoren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendCompanySms } = await import("./sms.server");
    const sb = supabaseAdmin as any;
    const { data: msg } = await sb.from("sms_inbound").select("tenant_id, user_id, application_id, from_number, to_number").eq("id", data.inboundId).maybeSingle();
    if (!msg) throw new Error("SMS nicht gefunden.");
    return sendCompanySms(sb, {
      tenantId: msg.tenant_id, userId: msg.user_id, applicationId: msg.application_id,
      phone: msg.from_number, text: data.text, kind: "reply", fromOverride: msg.to_number,
    });
  });

/** Admin schreibt eine neue SMS an eine Nummer im Namen einer Firma. */
export const sendNewSms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: z.string().uuid(), phone: z.string().trim().min(5).max(30), text: z.string().trim().min(1).max(600) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await (context.supabase as any).rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!ok) throw new Error("Nur für Administratoren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendCompanySms } = await import("./sms.server");
    const sb = supabaseAdmin as any;
    const { data: t } = await sb.from("tenants").select("sms_reply_number").eq("id", data.tenantId).maybeSingle();
    return sendCompanySms(sb, {
      tenantId: data.tenantId, userId: null, applicationId: null,
      phone: data.phone, text: data.text, kind: "manual", fromOverride: t?.sms_reply_number || null,
    });
  });
