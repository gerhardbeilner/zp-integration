import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PollResult } from "./sms-poll.server";

export type { PollResult };

// Abruf auf Knopfdruck bzw. aus dem Mitarbeiter-Portal, solange eine Nummer zugewiesen ist.
// Gibt nur Zähler zurück, nie SMS-Inhalte.
export const pollAnosimSms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<PollResult> => {
    const { runSmsPoll } = await import("./sms-poll.server");
    const r = await runSmsPoll();
    return { ...r, errors: r.errors.length ? ["Abruf teilweise fehlgeschlagen"] : [] };
  });
