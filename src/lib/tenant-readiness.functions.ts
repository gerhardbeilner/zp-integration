import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasMailSender, withResolvedSenders } from "./mail-sender";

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

async function getSupabaseAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export type ReadinessSeverity = "ok" | "warn" | "block";

export type ReadinessCheck = {
  key: string;
  group: "Versand" | "Auftritt" | "Termine" | "Interview" | "Mails" | "Onboarding";
  label: string;
  /** Klartext, was fehlt bzw. warum es passt. */
  detail: string;
  severity: ReadinessSeverity;
  /** Ziel im Admin, wo der Punkt behoben wird. */
  href?: string;
  /** Abschnitt im Firmen-Formular, der den Punkt behebt. */
  section?: "company" | "leader";
  /** Reiter auf der Zielseite. */
  search?: { section: string };
};

export type TenantReadiness = {
  tenant_id: string;
  tenant_name: string;
  passed: number;
  total: number;
  blocking: number;
  warnings: number;
  status: "green" | "yellow" | "red";
  checks: ReadinessCheck[];
};

function ok(check: Omit<ReadinessCheck, "severity">): ReadinessCheck {
  return { ...check, severity: "ok" };
}

/**
 * Go-Live-Checkliste je Mandant: prüft ausschließlich echte Daten, keine
 * manuellen Häkchen. „block" = mit diesem Punkt läuft die Bewerberkette nicht,
 * „warn" = funktioniert, sieht aber unfertig aus.
 */
export const getTenantReadiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TenantReadiness[]> => {
    await assertAdmin(context);
    const sb = await getSupabaseAdmin();

    const [{ data: tenants }, { data: landings }, { data: schedules }, { data: templates }, { data: senders }] =
      await Promise.all([
        sb.from("tenants").select("*").is("archived_at", null).order("name"),
        sb
          .from("landing_pages")
          .select(
            "id,tenant_id,slug,domain,flow_type,is_published,interview_mode,interview_system_prompt,interview_decision_prompt,booking_mode,calendly_url,linked_fasttrack_landing_id",
          ).is("archived_at", null),
        sb.from("availability_schedules").select("id,tenant_id,landing_page_id,timezone,active,min_notice_hours"),
        sb.from("contract_templates").select("tenant_id,employment_type,is_active"),
        sb.from("lead_mail_settings").select("tenant_id,sender_email"),
      ]);
    const senderTenants = new Set(
      withResolvedSenders((senders ?? []) as any[], (tenants ?? []) as any[]).filter((r) => hasMailSender(r)).map((r) => String(r.tenant_id)),
    );

    const scheduleIds = (schedules ?? []).map((s: any) => s.id);
    let rulesBySchedule: Record<string, number> = {};
    if (scheduleIds.length) {
      const { data: rules } = await sb.from("availability_rules").select("schedule_id").in("schedule_id", scheduleIds);
      for (const r of rules ?? []) {
        const k = String((r as any).schedule_id);
        rulesBySchedule[k] = (rulesBySchedule[k] ?? 0) + 1;
      }
    }

    const result: TenantReadiness[] = [];

    for (const t of (tenants ?? []) as any[]) {
      const checks: ReadinessCheck[] = [];
      const myLandings = (landings ?? []).filter((l: any) => l.tenant_id === t.id);
      const mySchedules = (schedules ?? []).filter(
        (s: any) => s.tenant_id === t.id || myLandings.some((l: any) => l.id === s.landing_page_id),
      );
      const myTemplates = (templates ?? []).filter((c: any) => c.tenant_id === t.id && c.is_active !== false);
      const allowed: string[] = Array.isArray(t.allowed_employment_types) && t.allowed_employment_types.length
        ? t.allowed_employment_types
        : ["minijob", "teilzeit", "vollzeit"];


      // ---------- Auftritt ----------
      const published = myLandings.filter((l: any) => l.is_published);
      checks.push(
        published.length
          ? ok({ key: "landing", group: "Auftritt", label: "Landingpage veröffentlicht", detail: `${published.length} veröffentlicht (${published.map((l: any) => l.domain || l.slug).join(", ")})`, href: "/admin/landing-generator" })
          : {
              key: "landing",
              group: "Auftritt",
              label: "Landingpage veröffentlicht",
              detail: myLandings.length ? "Seite(n) vorhanden, aber keine davon ist veröffentlicht." : "Für diese Domain existiert keine Landingpage.",
              severity: "block",
              href: "/admin/landing-generator",
            },
      );
      // ---------- Mails ----------
      const hasSender = senderTenants.has(t.id);
      checks.push(
        hasSender
          ? ok({ key: "mail_sender", group: "Mails", label: "E-Mail-Absender vorhanden", detail: "Zugangsdaten und Erinnerungen gehen von der Adresse der Firma raus (eigener Eintrag, Kontakt-E-Mail oder info@Domain)." })
          : {
              key: "mail_sender",
              group: "Mails",
              label: "E-Mail-Absender vorhanden",
              detail: "Für diese Firma ist weder eine Domain noch eine Absender-Adresse hinterlegt – Bewerber bekommen keine Mail mit ihren Zugangsdaten.",
              severity: "block",
              href: "/admin/settings",
              search: { section: "mail" },
            },
      );

      // ---------- Onboarding ----------
      checks.push(
        t.team_leader_name && t.team_leader_name !== "Teamleiter"
          ? ok({ key: "leader", group: "Onboarding", label: "Ansprechpartner gesetzt", detail: t.team_leader_name, href: "/admin/tenants", section: "leader" })
          : {
              key: "leader",
              group: "Onboarding",
              label: "Ansprechpartner gesetzt",
              detail: "Es steht noch der Platzhalter „Teamleiter“ — Bewerber sehen keinen echten Namen.",
              severity: "warn",
              href: "/admin/tenants",
              section: "leader",
            },
      );
      const missingCompany = [
        !t.company_address && "Firmenadresse",
        !t.company_city && "Ort",
        !t.company_ceo_name && "Geschäftsführer",
        !t.company_signature_url && "Firmen-Unterschrift",
      ].filter(Boolean) as string[];
      checks.push(
        missingCompany.length === 0
          ? ok({ key: "company_data", group: "Onboarding", label: "Firmendaten für Vertrag", detail: "Adresse, Ort, Geschäftsführer und Unterschrift hinterlegt.", href: "/admin/tenants", section: "company" })
          : {
              key: "company_data",
              group: "Onboarding",
              label: "Firmendaten für Vertrag",
              detail: `Fehlt: ${missingCompany.join(", ")} — der erzeugte Vertrag ist unvollständig.`,
              severity: "block",
              href: "/admin/tenants",
              section: "company",
            },
      );

      const blocking = checks.filter((c) => c.severity === "block").length;
      const warnings = checks.filter((c) => c.severity === "warn").length;
      result.push({
        tenant_id: t.id,
        tenant_name: t.name,
        passed: checks.filter((c) => c.severity === "ok").length,
        total: checks.length,
        blocking,
        warnings,
        status: blocking > 0 ? "red" : warnings > 0 ? "yellow" : "green",
        checks,
      });
    }

    return result;
  });