// Massen-Reminder-Zentrale (/admin/bewerbungen): Vorschau, Start und gebatchter Versand.
// Versand läuft in kleinen Paketen, die der Browser nacheinander anstößt – kein Aufruf läuft in ein Zeitlimit.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  REMINDER_STAGES, personGetsMail, personGetsSms, reminderVarsFor, renderReminderTemplate,
  summarizeReminderAudience, unknownReminderTags, type ReminderPerson, type ReminderSummary,
} from "./mass-reminder";
import type { StuckStage } from "./onboarding-position";
import { withResolvedSenders } from "./mail-sender";

async function assertAdmin(supabase: any, userId: string) {
  const { data: ok } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!ok) throw new Error("Nur für Administratoren.");
}

const stageSchema = z.enum(["ohne_vertrag", "ohne_ausweis", "bereit", "ohne_auftrag"]);
const channelsSchema = z.object({ mail: z.boolean(), sms: z.boolean() });
const audienceSchema = z.object({
  stage: stageSchema,
  tenantId: z.string().uuid().nullable().optional(),
  channels: channelsSchema,
});

export interface MassReminderPreview {
  stageCounts: Record<StuckStage, number>;
  summary: ReminderSummary;
  /** Die ersten Empfänger zur Sichtkontrolle. */
  sample: { name: string; company: string; email: string | null; phone: string | null; mail: boolean; sms: boolean; note: string | null }[];
  /** Werte der ersten Person, für die Live-Vorschau der Vorlage. */
  firstVars: ReturnType<typeof reminderVarsFor> | null;
}

const BLOCK_TEXT: Record<string, string> = {
  keine_adresse: "keine gültige E-Mail",
  abgemeldet_oder_unzustellbar: "abgemeldet oder unzustellbar",
  kein_absender: "Firma ohne Domain und ohne Mail-Absender (Einstellungen → E-Mail)",
  keine_nummer: "keine gültige Handynummer",
  sms_aus: "SMS für Firma ausgeschaltet",
  sms_abgemeldet: "SMS abbestellt (STOP)",
};

function noteFor(p: ReminderPerson): string | null {
  if (p.recentlyReminded) return "in den letzten 24 Stunden schon erinnert";
  const parts = [p.mailBlock ? `Mail: ${BLOCK_TEXT[p.mailBlock]}` : null, p.smsBlock ? `SMS: ${BLOCK_TEXT[p.smsBlock]}` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export const previewMassReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => audienceSchema.parse(d))
  .handler(async ({ data, context }): Promise<MassReminderPreview> => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadReminderPeople } = await import("./mass-reminder.server");
    const all = await loadReminderPeople(supabaseAdmin as any, { tenantId: data.tenantId ?? null });
    const stageCounts: Record<StuckStage, number> = { ohne_vertrag: 0, ohne_ausweis: 0, bereit: 0, ohne_auftrag: 0 };
    for (const p of all) stageCounts[p.stage]++;
    const people = all.filter((p) => p.stage === data.stage);
    const first = people.find((p) => personGetsMail(p, data.channels) || personGetsSms(p, data.channels)) ?? people[0] ?? null;
    return {
      stageCounts,
      summary: summarizeReminderAudience(people, data.channels),
      sample: people.slice(0, 100).map((p) => ({
        name: `${p.firstName} ${p.lastName}`.trim() || "—",
        company: p.company,
        email: p.email,
        phone: p.phone,
        mail: personGetsMail(p, data.channels),
        sms: personGetsSms(p, data.channels),
        note: noteFor(p),
      })),
      firstVars: first ? reminderVarsFor(first) : null,
    };
  });

const startSchema = audienceSchema.extend({
  subject: z.string().trim().max(200),
  body: z.string().trim().max(5000),
  smsBody: z.string().trim().max(640),
  /** Die Empfängerzahl, die der Admin in der Vorschau bestätigt hat. */
  confirmedRecipients: z.number().int().min(1),
});

export const startMassReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    const v = startSchema.parse(d);
    if (!v.channels.mail && !v.channels.sms) throw new Error("Bitte mindestens einen Kanal wählen.");
    if (v.channels.mail && (!v.subject || !v.body)) throw new Error("Betreff und E-Mail-Text fehlen.");
    if (v.channels.sms && !v.smsBody) throw new Error("Der SMS-Text fehlt.");
    const unknown = unknownReminderTags(`${v.subject}\n${v.body}\n${v.smsBody}`);
    if (unknown.length) throw new Error(`Unbekannte Platzhalter: ${unknown.map((u) => `{{${u}}}`).join(", ")}`);
    return v;
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadReminderPeople } = await import("./mass-reminder.server");
    const db = supabaseAdmin as any;

    // Empfänger werden auf dem Server neu ermittelt – die Liste aus dem Browser zählt nicht.
    const people = (await loadReminderPeople(db, { tenantId: data.tenantId ?? null }))
      .filter((p) => p.stage === data.stage)
      .filter((p) => personGetsMail(p, data.channels) || personGetsSms(p, data.channels));
    if (!people.length) throw new Error("Für diesen Filter gibt es gerade keine erreichbaren Empfänger.");
    if (people.length > data.confirmedRecipients) {
      throw new Error("Die Empfängerliste ist inzwischen größer geworden. Bitte Vorschau neu laden und erneut bestätigen.");
    }

    const label = REMINDER_STAGES.find((s) => s.key === data.stage)?.label ?? data.stage;
    const { data: camp, error } = await db.from("bulk_campaigns").insert({
      created_by: context.userId,
      name: `Reminder: ${label} (${new Date().toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })})`,
      subject: data.subject || `Reminder: ${label}`,
      body: data.body || data.smsBody,
      status: "running",
      filters: { kind: "mass_reminder", stage: data.stage, tenant_id: data.tenantId ?? null, channels: data.channels, sms_body: data.smsBody },
      total_count: people.length,
    }).select("id").single();
    if (error || !camp) throw new Error(error?.message ?? "Versand konnte nicht angelegt werden.");

    const rows = people.map((p) => ({
      campaign_id: camp.id,
      tenant_id: p.tenantId,
      application_id: p.applicationId,
      profile_id: p.userId,
      email: p.email ?? "",
      salutation: "",
      first_name: p.firstName,
      last_name: p.lastName,
      company_name: p.company,
      status: "queued",
    }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error: insErr } = await db.from("bulk_campaign_recipients").insert(rows.slice(i, i + 200));
      if (insErr) {
        await db.from("bulk_campaigns").update({ status: "cancelled" }).eq("id", camp.id);
        throw new Error(insErr.message);
      }
    }
    return { campaignId: camp.id as string, total: rows.length };
  });

export const processMassReminderBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ campaignId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadReminderPeople } = await import("./mass-reminder.server");
    const { sendViaResend, fromHeader } = await import("./lead-mailing.server");
    const { sendCompanySms } = await import("./sms.server");
    const db = supabaseAdmin as any;

    const { data: camp } = await db.from("bulk_campaigns").select("*").eq("id", data.campaignId).maybeSingle();
    if (!camp || camp.filters?.kind !== "mass_reminder") throw new Error("Versand nicht gefunden.");
    const idle = { processed: 0, mails: 0, sms: 0, failed: 0, skipped: 0, rateLimited: false };
    if (camp.status !== "running") return { ...idle, remaining: 0, status: String(camp.status) };

    const stage = camp.filters.stage as StuckStage;
    const channels = { mail: !!camp.filters.channels?.mail, sms: !!camp.filters.channels?.sms };
    const smsBody = String(camp.filters.sms_body ?? "");

    let apiKey: string | null = null;
    if (channels.mail) {
      const { data: sys } = await db.from("system_settings").select("resend_api_key").eq("id", 1).maybeSingle();
      apiKey = (sys?.resend_api_key as string | null)?.trim() || process.env["RESEND_API_KEY"] || null;
      if (!apiKey) throw new Error("Kein Resend API-Key hinterlegt.");
    }

    // Atomar reservieren: zwei gleichzeitige Aufrufe bekommen nie denselben Empfänger.
    const { data: claimed, error: claimErr } = await db.rpc("claim_bulk_recipients", { p_campaign_id: data.campaignId, p_limit: 10 });
    if (claimErr) throw new Error(claimErr.message);
    const batch: any[] = claimed ?? [];

    const userIds = batch.map((r) => String(r.profile_id)).filter(Boolean);
    // Stand direkt vor dem Versand neu prüfen: wer den Schritt inzwischen erledigt hat, bekommt nichts.
    const fresh = new Map((await loadReminderPeople(db, { userIds })).map((p) => [p.userId, p]));
    const tenantIds = Array.from(new Set(batch.map((r) => r.tenant_id).filter(Boolean)));
    const [sendersRes, tenantsRes] = tenantIds.length
      ? await Promise.all([
          db.from("lead_mail_settings").select("*").in("tenant_id", tenantIds),
          db.from("tenants").select("*").in("id", tenantIds),
        ])
      : [{ data: [] }, { data: [] }];
    const senderBy = new Map<string, any>(withResolvedSenders((sendersRes.data ?? []) as any[], (tenantsRes.data ?? []) as any[]).map((s) => [s.tenant_id, s]));
    const tenantBy = new Map<string, any>(((tenantsRes.data ?? []) as any[]).map((t) => [t.id, t]));

    let mails = 0, sms = 0, failed = 0, skipped = 0, sent = 0, rateLimited = false;
    const setRow = (id: string, patch: Record<string, unknown>) => db.from("bulk_campaign_recipients").update(patch).eq("id", id);

    for (let i = 0; i < batch.length; i++) {
      const r = batch[i];
      const p = fresh.get(String(r.profile_id));
      if (!p || p.stage !== stage) {
        skipped++;
        await setRow(r.id, { status: "skipped", reason: "Schritt inzwischen erledigt" });
        continue;
      }
      // "recentlyReminded" zählt hier nicht: die Person steht bewusst in genau diesem Versand.
      const now = { ...p, recentlyReminded: false };
      const vars = reminderVarsFor(p);
      const notes: string[] = [];
      let mailOk = false, smsOk = false, providerId: string | null = null;

      if (personGetsMail(now, channels) && p.email) {
        const sender = senderBy.get(p.tenantId);
        const tenant = tenantBy.get(p.tenantId);
        const subject = renderReminderTemplate(camp.subject, vars);
        const text = renderReminderTemplate(camp.body, vars);
        try {
          const res = await sendViaResend({
            apiKey: apiKey!,
            from: fromHeader(sender.sender_name, String(sender.sender_email).trim()),
            to: p.email,
            subject,
            text,
            replyTo: String(sender.sender_email).trim(),
            idempotencyKey: `mass-reminder-${r.id}`,
            kind: "employee",
            signature: {
              company: tenant?.name ?? p.company,
              name: sender.sig_name || sender.sender_name,
              position: sender.sig_position,
              phone: sender.sig_phone || tenant?.company_phone,
              email: sender.sender_email,
              website: sender.sig_website,
              address: sender.sig_address || tenant?.company_address,
              registerInfo: [tenant?.company_register_court, tenant?.company_register_number].filter(Boolean).join(" · ") || null,
              logoUrl: tenant?.logo_url,
              color: tenant?.primary_color,
            },
          });
          mailOk = true; mails++; providerId = res.id || null;
          notes.push("Mail gesendet");
          await db.from("lead_messages").insert({
            tenant_id: p.tenantId, application_id: p.applicationId, direction: "out", kind: "employee",
            from_email: sender.sender_email, to_email: p.email, peer_email: p.email,
            subject, body_text: text, provider_id: providerId, handled: true,
          }).then(() => null, () => null);
        } catch (e: any) {
          const msg = String(e?.message ?? e).slice(0, 200);
          if (/Resend 429/.test(msg)) {
            // Resend bremst: dieser und alle übrigen reservierten Empfänger warten auf den nächsten Durchlauf.
            const rest = batch.slice(i).map((x) => x.id);
            await db.from("bulk_campaign_recipients").update({ status: "queued" }).in("id", rest);
            rateLimited = true;
            break;
          }
          notes.push(`Mail fehlgeschlagen: ${msg}`);
        }
      } else if (channels.mail) {
        notes.push(`Mail: ${p.mailBlock ? BLOCK_TEXT[p.mailBlock] : "nicht möglich"}`);
      }

      if (personGetsSms(now, channels)) {
        const res = await sendCompanySms(db, {
          tenantId: p.tenantId, userId: p.userId, applicationId: p.applicationId, phone: p.phone,
          kind: `mass_reminder_${stage}`, text: renderReminderTemplate(smsBody, vars),
        }).catch(() => ({ status: "failed" as const, reason: "network" }));
        if (res.status === "sent") { smsOk = true; sms++; notes.push("SMS gesendet"); }
        else notes.push(`SMS ${res.status === "skipped" ? "übersprungen" : "fehlgeschlagen"}${res.reason ? `: ${res.reason}` : ""}`);
      } else if (channels.sms) {
        notes.push(`SMS: ${p.smsBlock ? BLOCK_TEXT[p.smsBlock] : "nicht möglich"}`);
      }

      if (mailOk || smsOk) {
        sent++;
        await setRow(r.id, { status: "sent", sent_at: new Date().toISOString(), provider_id: providerId, reason: notes.join(" · ").slice(0, 300) });
      } else {
        failed++;
        await setRow(r.id, { status: "failed", reason: notes.join(" · ").slice(0, 300) || "Kein Kanal möglich" });
      }
    }

    const { count: remaining } = await db.from("bulk_campaign_recipients")
      .select("id", { count: "exact", head: true }).eq("campaign_id", data.campaignId).eq("status", "queued");
    const status = (remaining ?? 0) === 0 ? "completed" : "running";
    await db.from("bulk_campaigns").update({
      sent_count: (camp.sent_count ?? 0) + sent,
      failed_count: (camp.failed_count ?? 0) + failed,
      skipped_count: (camp.skipped_count ?? 0) + skipped,
      status,
      updated_at: new Date().toISOString(),
    }).eq("id", data.campaignId);

    return { processed: batch.length, mails, sms, failed, skipped, rateLimited, remaining: remaining ?? 0, status };
  });

export const cancelMassReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ campaignId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any).from("bulk_campaigns").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", data.campaignId);
    return { ok: true };
  });
