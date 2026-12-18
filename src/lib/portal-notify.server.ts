import { sendCompanySms } from "./sms.server";
import { sendPortalMail } from "./portal-mail.server";
import { decideStartTask, activationLink } from "./start-task";

export function portalBaseFromTenantRow(t: { primary_domain?: string | null; domain?: string | null } | null): string | null {
  const domain = String(t?.primary_domain ?? t?.domain ?? "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "").replace(/^portal\./, "");
  return domain ? `https://portal.${domain}` : null;
}

export async function loadPersonContext(sb: any, userId: string) {
  const { data: profile } = await sb.from("profiles")
    .select("user_id, full_name, phone, tenant_id").eq("user_id", userId).maybeSingle();
  if (!profile?.tenant_id) return null;
  const { data: tenant } = await sb.from("tenants").select("name, domain, primary_domain").eq("id", profile.tenant_id).maybeSingle();
  const { data: u } = await sb.auth.admin.getUserById(userId);
  const email = u?.user?.email ?? null;
  const base = portalBaseFromTenantRow(tenant);
  if (!email || !base) return null;
  return { profile, tenant, email, base, company: String(tenant?.name ?? "Ihr Team") };
}

export async function notifyActivated(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as any;
  const ctx = await loadPersonContext(sb, userId);
  if (!ctx) return { ok: false, reason: "context_missing" };
  // Startauftrag der Firma automatisch einmal zuweisen.
  let assignmentId: string | null = null;
  let startTask: string = "none";
  const { data: tRow } = await sb.from("tenants").select("start_task_template_id").eq("id", ctx.profile.tenant_id).maybeSingle();
  const { data: existing } = await sb.from("task_assignments").select("id, task_template_id").eq("user_id", userId);
  const decision = decideStartTask(tRow?.start_task_template_id ?? null, existing ?? []);
  if (decision.action === "reuse") { assignmentId = decision.assignmentId; startTask = "reused"; }
  if (decision.action === "assign") {
    const { data: ins, error } = await sb.from("task_assignments").insert({ user_id: userId, task_template_id: decision.templateId }).select("id").single();
    if (error) console.warn("[activated] start_task_assign_failed", error.message);
    else { assignmentId = ins.id; startTask = "assigned"; }
  }
  const link = activationLink(ctx.base, assignmentId);
  const first = String(ctx.profile.full_name ?? "").split(/\s+/)[0] ?? "";
  const mail = await sendPortalMail({
    to: ctx.email, fullName: ctx.profile.full_name ?? "", tenantId: ctx.profile.tenant_id, link,
    subject: `Willkommen im Team von ${ctx.company}!`,
    headline: "Sie sind freigeschaltet",
    intro: `${first ? `Hallo ${first}, ` : ""}herzlich willkommen im Team! Ihr Zugang ist jetzt vollständig freigeschaltet. ${assignmentId ? "Ihr erster Auftrag wartet schon auf Sie." : "Ihren ersten Auftrag finden Sie im Portal."}`,
    buttonLabel: assignmentId ? "Ersten Auftrag starten" : "Zum Portal",
    requestId: `activated-${userId}`,
  });
  const sms = await sendCompanySms(sb, {
    tenantId: ctx.profile.tenant_id, userId, phone: ctx.profile.phone, kind: "activated",
    text: `${ctx.company}: Willkommen im Team! Sie sind freigeschaltet. Ihr erster Auftrag: ${link}`,
  });
  // Ab jetzt zählt die "kein Auftrag gebucht"-Erinnerung ab der Freischaltung.
  await sb.from("portal_reminder_log").upsert({ user_id: userId, kind: "activated_at", sent_at: new Date().toISOString() }, { onConflict: "user_id,kind" });
  return { ok: true, mail: mail.ok, sms: sms.status, startTask };
}
