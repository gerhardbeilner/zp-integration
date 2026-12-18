import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEFAULT_ONBOARDING_FAQS, type OnboardingFaqItem } from "./onboarding-checks";

async function assertAdmin(supabase: any, userId: string) {
  const { data: isAdmin } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (!isAdmin) throw new Error("Kein Admin-Zugriff.");
}

export const listOnboardingFaqs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input?: { tenantId?: string | null; includeInactive?: boolean }) => input ?? {})
  .handler(async ({ data, context }): Promise<OnboardingFaqItem[]> => {
    const db = context.supabase as any;
    let query = db
      .from("onboarding_faqs")
      .select("id, tenant_id, question, answer, sort_order, is_active")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(100);

    if (!data.includeInactive) {
      query = query.eq("is_active", true);
    }

    const { data: rows, error } = await query;
    if (error || !rows || rows.length === 0) {
      return DEFAULT_ONBOARDING_FAQS;
    }

    if (data.tenantId) {
      const tenantSpecific = rows.filter((r: any) => r.tenant_id === data.tenantId);
      const globalRows = rows.filter((r: any) => !r.tenant_id);
      return tenantSpecific.length > 0 ? [...tenantSpecific, ...globalRows] : globalRows;
    }

    return rows;
  });

export const saveOnboardingFaq = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      id?: string;
      tenant_id?: string | null;
      question: string;
      answer: string;
      sort_order?: number;
      is_active?: boolean;
    }) => {
      if (!input.question?.trim() || !input.answer?.trim()) {
        throw new Error("Frage und Antwort dürfen nicht leer sein.");
      }
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const payload = {
      tenant_id: data.tenant_id || null,
      question: data.question.trim(),
      answer: data.answer.trim(),
      sort_order: typeof data.sort_order === "number" ? data.sort_order : 10,
      is_active: data.is_active ?? true,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { error } = await db.from("onboarding_faqs").update(payload).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true, id: data.id };
    }

    const { data: inserted, error } = await db
      .from("onboarding_faqs")
      .insert(payload)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, id: inserted?.id };
  });

export const deleteOnboardingFaq = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => {
    if (!input?.id) throw new Error("id erforderlich");
    return input;
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("onboarding_faqs").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });