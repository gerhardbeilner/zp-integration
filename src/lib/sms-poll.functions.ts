import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PollResult } from "./sms-poll.server";

export type { PollResult };

// Abruf auf Knopfdruck bzw. aus dem Mitarbeiter-Portal, solange eine Nummer zugewiesen ist.
// Gibt nur Zähler zurück, nie SMS-Inhalte.
export const pollAnosimSms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PollResult> => {
    // Nur wer die SMS auch sehen darf: Verwaltung oder Mitarbeiter mit aktuell zugewiesener Nummer.
    const { data: isStaff } = await (context.supabase as any).rpc("is_admin_staff", { _user_id: context.userId });
    if (!isStaff) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: mine } = await (supabaseAdmin as any)
        .from("sms_assignments").select("id").eq("user_id", context.userId).eq("is_active", true).limit(1);
      if (!mine?.length) throw new Error("Nicht autorisiert");
    }
    const { runSmsPoll } = await import("./sms-poll.server");
    const r = await runSmsPoll();
    return { ...r, errors: r.errors.length ? ["Abruf teilweise fehlgeschlagen"] : [] };
  });
