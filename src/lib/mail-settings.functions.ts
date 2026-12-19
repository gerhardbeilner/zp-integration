import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveMailSender, senderMatchesDomains } from "./mail-sender";

async function requireAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase
    .from("user_roles").select("role").eq("user_id", ctx.userId).eq("role", "admin").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Nicht autorisiert");
}

const mask = (v: string | null | undefined) => (v?.trim() ? `••••••••${v.trim().slice(-4)}` : null);

/** Stand des Mail-Zugangs: Schlüssel nur maskiert, dazu der Absender jeder Firma. */
export const loadMailSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [sys, tenants, senders] = await Promise.all([
      db.from("system_settings").select("resend_api_key, resend_webhook_secret").eq("id", 1).maybeSingle(),
      db.from("tenants").select("id, name, domain, primary_domain, company_email").is("archived_at", null).order("name"),
      db.from("lead_mail_settings").select("tenant_id, sender_email, sender_name"),
    ]);
    if (sys.error) throw new Error("Der Mail-Zugang konnte nicht geladen werden.");
    if (tenants.error) throw new Error("Die Firmen konnten nicht geladen werden.");
    if (senders.error) throw new Error("Die Absender konnten nicht geladen werden.");
    const senderBy = new Map<string, any>(((senders.data ?? []) as any[]).map((s) => [String(s.tenant_id), s]));
    return {
      resendKeyMasked: mask(sys.data?.resend_api_key) ?? (process.env["RESEND_API_KEY"] ? "auf dem Server hinterlegt" : null),
      webhookSecretMasked: mask(sys.data?.resend_webhook_secret) ?? (process.env["RESEND_WEBHOOK_SECRET"] ? "auf dem Server hinterlegt" : null),
      companies: ((tenants.data ?? []) as any[]).map((t) => {
        const own = senderBy.get(String(t.id));
        // Womit die Firma tatsächlich sendet – auch ohne eigenen Eintrag.
        const active = resolveMailSender(own, t);
        return {
          tenant_id: String(t.id),
          name: String(t.name ?? ""),
          domain: String(t.primary_domain ?? t.domain ?? ""),
          sender_email: (own?.sender_email as string | null) ?? null,
          sender_name: (own?.sender_name as string | null) ?? null,
          active_email: active?.email ?? null,
          active_name: active?.name ?? null,
          active_source: active?.source ?? null,
        };
      }),
    };
  });

const SenderInput = z.object({
  tenant_id: z.string().uuid(),
  sender_email: z.string().trim().toLowerCase().email("Bitte eine gültige E-Mail-Adresse eintragen.").max(200).nullable(),
  sender_name: z.string().trim().max(120).nullable(),
});

/** Speichert nur Absender-Adresse und -Name einer Firma; alle übrigen Versand-Einstellungen bleiben unberührt. */
export const saveTenantSender = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SenderInput.parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: tenant, error: tenantError } = await db
      .from("tenants").select("id, domain, primary_domain").eq("id", data.tenant_id).maybeSingle();
    if (tenantError) throw new Error("Die Firma konnte nicht geladen werden.");
    if (!tenant) throw new Error("Firma nicht gefunden.");
    if (data.sender_email && !senderMatchesDomains(data.sender_email, [tenant.domain, tenant.primary_domain])) {
      throw new Error(`Die Absender-Adresse muss zur Domain der Firma gehören (${tenant.primary_domain ?? tenant.domain}).`);
    }
    const { data: rows, error } = await db.from("lead_mail_settings")
      .upsert({
        tenant_id: data.tenant_id,
        sender_email: data.sender_email,
        sender_name: data.sender_name || null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "tenant_id" })
      .select("tenant_id, sender_email");
    if (error) throw new Error("Der Absender konnte nicht gespeichert werden.");
    if (!rows?.[0] || (rows[0].sender_email ?? null) !== data.sender_email) {
      throw new Error("Der Absender wurde nicht übernommen – bitte erneut versuchen.");
    }
    return { ok: true };
  });
