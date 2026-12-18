import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Nach manueller Freischaltung: Willkommens-Mail + SMS (Sofortnachricht, rund um die Uhr). */
export const notifyEmployeeActivated = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ user_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: role } = await (context.supabase as any)
      .from("user_roles").select("role").eq("user_id", context.userId).eq("role", "admin").maybeSingle();
    if (!role) throw new Error("Nicht autorisiert");
    const { notifyActivated } = await import("./portal-notify.server");
    return notifyActivated(data.user_id);
  });
