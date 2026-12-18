import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function requireAdmin(ctx: { supabase: any; userId: string }) {
  const { data } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (!data) throw new Error("Forbidden");
}

export const listQuizQuestions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { tenantId?: string | null }) => input)
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    let q = (context.supabase as any)
      .from("quiz_questions")
      .select("id, tenant_id, question, options, sort_order, active")
      .order("sort_order", { ascending: true });
    q = data.tenantId ? q.eq("tenant_id", data.tenantId) : q.is("tenant_id", null);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return { rows: rows ?? [] };
  });

const SaveQuestionSchema = z.object({
  id: z.string().uuid().optional(),
  tenant_id: z.string().uuid().nullable().optional(),
  question: z.string().min(2).max(300),
  options: z.array(z.string().min(1).max(120)).min(2).max(8),
  sort_order: z.number().int().min(0).max(999).default(0),
  active: z.boolean().default(true),
});

export const saveQuizQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.infer<typeof SaveQuestionSchema>) => SaveQuestionSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const payload = {
      tenant_id: data.tenant_id ?? null,
      question: data.question.trim(),
      options: data.options.map((o) => o.trim()).filter(Boolean),
      sort_order: data.sort_order,
      active: data.active,
    };
    if (data.id) {
      const { error } = await (context.supabase as any).from("quiz_questions").update(payload).eq("id", data.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await (context.supabase as any).from("quiz_questions").insert(payload);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const deleteQuizQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { error } = await (context.supabase as any).from("quiz_questions").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getAutoMailDashboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const [{ data: settings }, { data: logs }] = await Promise.all([
      (context.supabase as any).from("auto_mail_settings").select("*").eq("id", "global").maybeSingle(),
      (context.supabase as any)
        .from("auto_mail_logs")
        .select("id, recipient_email, kind, attempt_no, status, reason, subject, sent_at, created_at")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    return {
      settings: settings ?? {
        id: "global",
        paused: false,
        enabled_kinds: {
          no_booking_24h: false,
          no_booking_72h: false,
          interview_reminder_1h: false,
          registration_pending_24h: false,
          registration_pending_72h: false,
        },
        max_per_person_per_day: 1,
        max_per_kind: 2,
        window_start_hour: 8,
        window_end_hour: 20,
        max_bounce_rate_pct: 5,
      },
      logs: logs ?? [],
    };
  });

const SaveAutoMailSettingsSchema = z.object({
  paused: z.boolean(),
  enabled_kinds: z.record(z.string(), z.boolean()),
  window_start_hour: z.number().int().min(0).max(23).default(8),
  window_end_hour: z.number().int().min(1).max(24).default(20),
  max_per_person_per_day: z.number().int().min(1).max(5).default(1),
  max_per_kind: z.number().int().min(1).max(5).default(2),
  max_bounce_rate_pct: z.number().min(1).max(25).default(5),
});

export const saveAutoMailSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.infer<typeof SaveAutoMailSettingsSchema>) => SaveAutoMailSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { error } = await (context.supabase as any)
      .from("auto_mail_settings")
      .upsert({ id: "global", ...data, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getLandingFunnelStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: landings }, { data: apps }, { data: quizAnswers }, { data: profiles }] = await Promise.all([
      supabaseAdmin.from("landing_pages").select("id, slug, domain, booking_mode").is("archived_at", null).order("updated_at", { ascending: false }).limit(200),
      supabaseAdmin.from("applications").select("id, source_landing_id, booking_status, user_id, email").limit(5000),
      (supabaseAdmin as any).from("application_quiz_answers").select("application_id").limit(10000),
      supabaseAdmin.from("profiles").select("user_id, application_id, onboarding_completed, is_approved").limit(5000),
    ]);

    const quizDoneSet = new Set<string>((quizAnswers ?? []).map((r: any) => String(r.application_id)));
    const profileByApp = new Map<string, any>();
    const profileByUser = new Map<string, any>();
    for (const p of (profiles ?? []) as any[]) {
      if (p.application_id) profileByApp.set(String(p.application_id), p);
      if (p.user_id) profileByUser.set(String(p.user_id), p);
    }

    const rows = ((landings ?? []) as any[]).map((lp) => {
      const lpApps = ((apps ?? []) as any[]).filter((a) => a.source_landing_id === lp.id);
      let step2 = 0;
      let registered = 0;
      let onboardingDone = 0;
      let approved = 0;
      const mode = lp.booking_mode || "calendly";
      for (const a of lpApps) {
        if (mode === "quiz" && quizDoneSet.has(String(a.id))) step2++;
        else if (mode === "calendly" && a.booking_status && a.booking_status !== "none" && a.booking_status !== "pending") step2++;
        else if (mode === "email") step2++;
        const prof = profileByApp.get(String(a.id)) || (a.user_id ? profileByUser.get(String(a.user_id)) : null);
        if (prof) {
          registered++;
          if (prof.onboarding_completed) onboardingDone++;
          if (prof.is_approved) approved++;
        }
      }
      return {
        id: lp.id,
        slug: lp.slug,
        domain: lp.domain,
        booking_mode: mode,
        applications: lpApps.length,
        step2,
        registered,
        onboardingDone,
        approved,
      };
    });
    return { rows };
  });