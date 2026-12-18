import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkStandardContract, EMPLOYMENT_TYPES } from "./contract-templates";

async function requireAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase
    .from("user_roles").select("role").eq("user_id", ctx.userId).eq("role", "admin").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Nicht autorisiert");
}

/** Gespeicherte Standardverträge und die Firmen für die Vorschau. */
export const loadStandardContracts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [stored, tenants] = await Promise.all([
      db.from("standard_contracts").select("employment_type, content, updated_at"),
      db.from("tenants").select("id, name, company_ceo_name, company_address, company_city").is("archived_at", null).order("name"),
    ]);
    if (stored.error) throw new Error("Die Verträge konnten nicht geladen werden.");
    if (tenants.error) throw new Error("Die Firmen konnten nicht geladen werden.");
    return {
      stored: ((stored.data ?? []) as any[]).map((r) => ({
        employment_type: String(r.employment_type),
        content: String(r.content ?? ""),
        updated_at: (r.updated_at as string | null) ?? null,
      })),
      companies: ((tenants.data ?? []) as any[]).map((t) => ({
        id: String(t.id),
        name: String(t.name ?? ""),
        ceo: String(t.company_ceo_name ?? ""),
        address: String(t.company_address ?? ""),
        city: String(t.company_city ?? ""),
      })),
    };
  });

const SaveInput = z.object({
  employment_type: z.enum(EMPLOYMENT_TYPES),
  content: z.string().max(60000, "Der Vertragstext ist zu lang.").superRefine((value, ctx) => {
    for (const message of checkStandardContract(value)) ctx.addIssue({ code: "custom", message });
  }),
});

/** Speichert den Standardvertrag einer Beschäftigungsart für alle Firmen. */
export const saveStandardContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => {
    const parsed = SaveInput.safeParse(i);
    if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join(" "));
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: rows, error } = await db.from("standard_contracts")
      .upsert({
        employment_type: data.employment_type,
        content: data.content,
        updated_at: new Date().toISOString(),
        updated_by: context.userId,
      }, { onConflict: "employment_type" })
      .select("employment_type, content");
    if (error) throw new Error("Der Vertrag konnte nicht gespeichert werden.");
    if (rows?.[0]?.content !== data.content) throw new Error("Der Vertrag wurde nicht übernommen – bitte erneut versuchen.");
    return { ok: true };
  });

/** Entfernt den gespeicherten Text; danach gilt wieder der mitgelieferte Originaltext. */
export const resetStandardContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ employment_type: z.enum(EMPLOYMENT_TYPES) }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { error } = await db.from("standard_contracts").delete().eq("employment_type", data.employment_type);
    if (error) throw new Error("Der Vertrag konnte nicht zurückgesetzt werden.");
    return { ok: true };
  });
