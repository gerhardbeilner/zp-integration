import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const setPortalArchive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ kind: z.enum(["tenant", "landing"]), id: z.string().uuid(), archived: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase.rpc as any)("set_portal_archive", { _kind: data.kind, _id: data.id, _archived: data.archived });
    if (error) throw new Error(error.message);
    return { ok: true };
  });