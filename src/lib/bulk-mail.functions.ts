import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { evaluateBulkCandidates, renderBulkTemplate, type BulkCandidateInput } from "./bulk-mail";
import { normalizeMailAddress } from "./lead-mailing";
import { hasMailSender, withResolvedSenders } from "./mail-sender";

async function assertAdmin(supabase: any, userId: string) {
  const { data: ok } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!ok) throw new Error("Nur für Administratoren.");
}

function splitName(fullName?: string | null): { firstName: string; lastName: string } {
  const parts = String(fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0]!, lastName: "" };
  return { firstName: parts[0]!, lastName: parts.slice(1).join(" ") };
}

export interface BulkFilterInput {
  audience: "applications" | "employees" | "all";
  tenantId?: string | null;
  status?: string | null;
  folderId?: string | null;
  daysBack?: number | null;
  recentContactDays: number;
}

export const getBulkFilterOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [tenantsRes, foldersRes] = await Promise.all([
      db.from("tenants").select("id, name").is("archived_at", null).order("name"),
      db.from("mail_folders").select("id, name").order("sort_order"),
    ]);
    return {
      tenants: (tenantsRes.data ?? []) as { id: string; name: string }[],
      folders: (foldersRes.data ?? []) as { id: string; name: string }[],
    };
  });

export const previewBulkCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: BulkFilterInput) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const sinceIso = data.daysBack && data.daysBack > 0
      ? new Date(Date.now() - data.daysBack * 24 * 60 * 60 * 1000).toISOString()
      : null;

    const [tenantsRes, sendersRes, msgsRes, folderRes] = await Promise.all([
      db.from("tenants").select("id, name, domain, primary_domain, company_email, archived_at"),
      db.from("lead_mail_settings").select("tenant_id, sender_email"),
      db.from("lead_messages").select("peer_email, direction, created_at, bounced_at, status").order("created_at", { ascending: false }).limit(5000),
      data.folderId
        ? db.from("mail_folder_assignments").select("peer_email").eq("folder_id", data.folderId).limit(2000)
        : Promise.resolve({ data: null }),
    ]);

    const activeTenants = new Map<string, string>();
    for (const t of (tenantsRes.data ?? []) as any[]) {
      if (!t.archived_at) activeTenants.set(t.id, t.name);
    }
    const activeSendersByTenant: Record<string, string> = {};
    for (const s of withResolvedSenders((sendersRes.data ?? []) as any[], (tenantsRes.data ?? []) as any[])) {
      if (s.tenant_id && s.sender_email && hasMailSender(s) && activeTenants.has(s.tenant_id)) {
        activeSendersByTenant[s.tenant_id] = s.sender_email.trim();
      }
    }

    const blockedEmails = new Set<string>();
    const lastContactByEmail: Record<string, string> = {};
    for (const m of (msgsRes.data ?? []) as any[]) {
      const norm = normalizeMailAddress(m.peer_email);
      if (!norm) continue;
      if (m.bounced_at || m.status === "bounced" || m.status === "unsubscribed") blockedEmails.add(norm);
      if (m.direction === "out" && !lastContactByEmail[norm]) lastContactByEmail[norm] = m.created_at;
    }

    const folderEmails = folderRes.data
      ? new Set((folderRes.data as any[]).map((r) => normalizeMailAddress(r.peer_email)).filter(Boolean))
      : null;

    const candidates: BulkCandidateInput[] = [];

    if (data.audience === "applications" || data.audience === "all") {
      let q = db
        .from("applications")
        .select("id, tenant_id, email, first_name, last_name, status, created_at")
        .order("created_at", { ascending: false })
        .limit(2000);
      if (data.tenantId) q = q.eq("tenant_id", data.tenantId);
      if (data.status) q = q.eq("status", data.status);
      if (sinceIso) q = q.gte("created_at", sinceIso);
      const { data: apps } = await q;
      for (const a of (apps ?? []) as any[]) {
        if (a.tenant_id && !activeTenants.has(a.tenant_id)) continue;
        if (folderEmails && !folderEmails.has(normalizeMailAddress(a.email))) continue;
        candidates.push({
          key: `app:${a.id}`,
          source: "application",
          applicationId: a.id,
          profileId: null,
          tenantId: a.tenant_id ?? null,
          companyName: a.tenant_id ? activeTenants.get(a.tenant_id) ?? null : null,
          email: a.email ?? null,
          salutation: "Guten Tag",
          firstName: a.first_name ?? "",
          lastName: a.last_name ?? "",
          status: a.status ?? null,
        });
      }
    }

    if (data.audience === "employees" || data.audience === "all") {
      let q = db
        .from("profiles")
        .select("user_id, tenant_id, email, full_name, status, created_at")
        .neq("status", "deaktiviert")
        .order("created_at", { ascending: false })
        .limit(2000);
      if (data.tenantId) q = q.eq("tenant_id", data.tenantId);
      if (data.status) q = q.eq("status", data.status);
      if (sinceIso) q = q.gte("created_at", sinceIso);
      const { data: profs } = await q;
      for (const p of (profs ?? []) as any[]) {
        if (p.tenant_id && !activeTenants.has(p.tenant_id)) continue;
        if (folderEmails && !folderEmails.has(normalizeMailAddress(p.email))) continue;
        const { firstName, lastName } = splitName(p.full_name);
        candidates.push({
          key: `emp:${p.user_id}`,
          source: "employee",
          applicationId: null,
          profileId: p.user_id,
          tenantId: p.tenant_id ?? null,
          companyName: p.tenant_id ? activeTenants.get(p.tenant_id) ?? null : null,
          email: p.email ?? null,
          salutation: "Guten Tag",
          firstName,
          lastName,
          status: p.status ?? null,
        });
      }
    }

    return evaluateBulkCandidates(candidates, {
      activeSendersByTenant,
      blockedEmails,
      lastContactByEmail,
      recentDays: data.recentContactDays ?? 7,
    });
  });

export const createBulkCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: {
    name: string;
    subject: string;
    body: string;
    filters: BulkFilterInput;
    recipients: {
      tenantId: string | null;
      applicationId?: string | null;
      profileId?: string | null;
      email: string;
      salutation?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      companyName?: string | null;
    }[];
  }) => {
    if (!input.subject.trim() || !input.body.trim()) throw new Error("Betreff und Nachricht sind erforderlich.");
    if (!input.recipients.length) throw new Error("Mindestens ein Empfänger muss ausgewählt sein.");
    return input;
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: camp, error } = await db
      .from("bulk_campaigns")
      .insert({
        created_by: context.userId,
        name: data.name.trim() || data.subject.trim().slice(0, 80),
        subject: data.subject.trim(),
        body: data.body.trim(),
        status: "running",
        filters: data.filters,
        total_count: data.recipients.length,
      })
      .select("id")
      .single();
    if (error || !camp) throw new Error(error?.message ?? "Kampagne konnte nicht angelegt werden.");

    const rows = data.recipients.map((r) => ({
      campaign_id: camp.id,
      tenant_id: r.tenantId,
      application_id: r.applicationId ?? null,
      profile_id: r.profileId ?? null,
      email: r.email.trim().toLowerCase(),
      salutation: r.salutation ?? "Guten Tag",
      first_name: r.firstName ?? "",
      last_name: r.lastName ?? "",
      company_name: r.companyName ?? "",
      status: "queued",
    }));

    for (let i = 0; i < rows.length; i += 200) {
      const { error: insErr } = await db.from("bulk_campaign_recipients").insert(rows.slice(i, i + 200));
      if (insErr) throw new Error(insErr.message);
    }

    return { campaignId: camp.id as string, total: rows.length };
  });

export const processBulkBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { campaignId: string; batchSize?: number }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendViaResend, fromHeader } = await import("./lead-mailing.server");
    const db = supabaseAdmin as any;

    const { data: camp } = await db.from("bulk_campaigns").select("*").eq("id", data.campaignId).maybeSingle();
    if (!camp) throw new Error("Kampagne nicht gefunden.");
    if (camp.status !== "running") return { processed: 0, remaining: 0, status: camp.status as string };

    const { data: sys } = await db.from("system_settings").select("resend_api_key").eq("id", 1).maybeSingle();
    const apiKey = (sys?.resend_api_key as string | null)?.trim() || process.env["RESEND_API_KEY"] || null;
    if (!apiKey) throw new Error("Kein Resend API-Key hinterlegt.");

    const { data: claimed, error: claimErr } = await db.rpc("claim_bulk_recipients", {
      p_campaign_id: data.campaignId,
      p_limit: Math.min(Math.max(data.batchSize ?? 10, 1), 25),
    });
    if (claimErr) throw new Error(claimErr.message);
    const batch: any[] = claimed ?? [];

    const tenantIds = Array.from(new Set(batch.map((r) => r.tenant_id).filter(Boolean)));
    const [sendersRes, tenantsRes] = tenantIds.length
      ? await Promise.all([
          db.from("lead_mail_settings").select("*").in("tenant_id", tenantIds),
          db.from("tenants").select("id, name, domain, primary_domain, company_email, company_phone, company_address, company_register_court, company_register_number, logo_url, primary_color").in("id", tenantIds),
        ])
      : [{ data: [] }, { data: [] }];

    const senderByTenant = new Map<string, any>(withResolvedSenders((sendersRes.data ?? []) as any[], (tenantsRes.data ?? []) as any[]).map((s) => [s.tenant_id, s]));
    const tenantById = new Map<string, any>((tenantsRes.data ?? []).map((t: any) => [t.id, t]));

    let sentNow = 0;
    let failedNow = 0;

    for (const r of batch) {
      const sender = r.tenant_id ? senderByTenant.get(r.tenant_id) : null;
      const tenant = r.tenant_id ? tenantById.get(r.tenant_id) : null;
      if (!hasMailSender(sender)) {
        failedNow++;
        await db.from("bulk_campaign_recipients").update({ status: "failed", reason: "Kein Absender für Firma hinterlegt" }).eq("id", r.id);
        continue;
      }

      const vars = {
        salutation: r.salutation,
        firstName: r.first_name,
        lastName: r.last_name,
        companyName: r.company_name || tenant?.name || "",
      };
      const subject = renderBulkTemplate(camp.subject, vars);
      const bodyText = renderBulkTemplate(camp.body, vars);
      const signature = {
        company: tenant?.name ?? r.company_name,
        name: sender.sig_name || sender.sender_name,
        position: sender.sig_position,
        phone: sender.sig_phone || tenant?.company_phone,
        email: sender.sender_email,
        website: sender.sig_website,
        address: sender.sig_address || tenant?.company_address,
        registerInfo: [tenant?.company_register_court, tenant?.company_register_number].filter(Boolean).join(" · ") || null,
        logoUrl: tenant?.logo_url,
        color: tenant?.primary_color,
      };

      try {
        const res = await sendViaResend({
          apiKey,
          from: fromHeader(sender.sender_name, sender.sender_email.trim()),
          to: r.email,
          subject,
          text: bodyText,
          replyTo: sender.sender_email.trim(),
          kind: "lead",
          signature,
        });
        sentNow++;
        await db.from("bulk_campaign_recipients").update({
          status: "sent",
          provider_id: res.id,
          sent_at: new Date().toISOString(),
          reason: null,
        }).eq("id", r.id);

        await db.from("lead_messages").insert({
          tenant_id: r.tenant_id,
          application_id: r.application_id,
          profile_id: r.profile_id,
          peer_email: r.email,
          direction: "out",
          kind: r.profile_id ? "employee" : "lead",
          subject,
          body_text: bodyText,
          provider_id: res.id,
          status: "sent",
        });
      } catch (e: any) {
        failedNow++;
        const msg = String(e?.message ?? e).slice(0, 300);
        await db.from("bulk_campaign_recipients").update({
          status: "failed",
          reason: msg,
        }).eq("id", r.id);
      }
    }

    const { count: remaining } = await db
      .from("bulk_campaign_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", data.campaignId)
      .eq("status", "queued");

    const nextStatus = (remaining ?? 0) === 0 ? "completed" : camp.status;
    await db.from("bulk_campaigns").update({
      sent_count: (camp.sent_count ?? 0) + sentNow,
      failed_count: (camp.failed_count ?? 0) + failedNow,
      status: nextStatus,
      updated_at: new Date().toISOString(),
    }).eq("id", data.campaignId);

    return { processed: batch.length, sentNow, failedNow, remaining: remaining ?? 0, status: nextStatus };
  });

export const listBulkCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data } = await db.from("bulk_campaigns").select("*").order("created_at", { ascending: false }).limit(30);
    return (data ?? []) as any[];
  });

export const getBulkCampaignFailures = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { campaignId: string }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: rows } = await db
      .from("bulk_campaign_recipients")
      .select("id, email, first_name, last_name, company_name, application_id, profile_id, reason")
      .eq("campaign_id", data.campaignId)
      .eq("status", "failed")
      .order("created_at", { ascending: false })
      .limit(500);
    return (rows ?? []) as any[];
  });

export const setBulkCampaignStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { campaignId: string; status: "running" | "paused" | "cancelled" }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    await db.from("bulk_campaigns").update({ status: data.status, updated_at: new Date().toISOString() }).eq("id", data.campaignId);
    return { ok: true };
  });