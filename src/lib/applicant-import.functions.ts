import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ApplicantImportInput } from "./applicant-import";

export const importApplicantLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ApplicantImportInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: role, error } = await context.supabase.from("user_roles")
      .select("role").eq("user_id", context.userId).eq("role", "admin").maybeSingle();
    if (error || !role) throw new Error("Nur Administratoren dürfen Leads importieren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { importApplicant } = await import("./applicant-import.server");
    return importApplicant(supabaseAdmin, data);
  });
