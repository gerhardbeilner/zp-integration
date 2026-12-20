import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Mitarbeiter sperren / freigeben.
 * Gesperrte Konten können sich nicht mehr anmelden und nicht neu registrieren
 * (die Adresse ist bereits vergeben) und verlieren ihre Verwaltungsrechte.
 * Der Mitarbeiter sieht davon nichts (normale Fehlermeldung beim Login).
 */

async function assertAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Nicht autorisiert");
}

const BlockSchema = z.object({
  user_id: z.string().uuid(),
  blocked: z.boolean(),
});

export const setEmployeeBlocked = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => BlockSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    if (data.blocked && data.user_id === context.userId) throw new Error("Das eigene Konto kann nicht gesperrt werden.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sb = supabaseAdmin as any;

    const { error } = await sb
      .from("profiles")
      .update({
        is_blocked: data.blocked,
        blocked_at: data.blocked ? new Date().toISOString() : null,
        blocked_by: data.blocked ? context.userId : null,
      })
      .eq("user_id", data.user_id);
    if (error) throw new Error(error.message);

    // Eine Sperre entzieht sofort alle Verwaltungsrechte. Ein bereits ausgestelltes Anmelde-Token
    // bleibt kurz gültig – ohne Rolle öffnet es aber keine Verwaltungsfunktion mehr.
    // Nach dem Freigeben vergibt ein Admin die Rolle bei Bedarf neu.
    if (data.blocked) {
      const { error: roleErr } = await sb.from("user_roles").delete().eq("user_id", data.user_id);
      if (roleErr) throw new Error(`Rechte konnten nicht entzogen werden: ${roleErr.message}`);
    }

    // Laufende Sitzung beenden, damit die Sperre sofort greift.
    if (data.blocked) {
      try {
        await supabaseAdmin.auth.admin.signOut(data.user_id as any);
      } catch {
        /* Sitzung läuft spätestens beim nächsten Token-Refresh aus */
      }
    }

    try {
      await sb.from("activity_log").insert({
        action: data.blocked ? "mitarbeiter_gesperrt" : "mitarbeiter_freigegeben",
        entity_type: "profile",
        entity_id: data.user_id,
        actor_id: context.userId,
        comment: data.blocked ? "Zugang gesperrt" : "Zugang wieder freigegeben",
      });
    } catch {
      /* Protokoll ist optional */
    }

    return { ok: true, blocked: data.blocked };
  });
