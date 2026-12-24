import { createFileRoute } from "@tanstack/react-router";
import { getBerlinHour } from "@/lib/auto-mail-guard";
import { isReminderHour, nextPortalReminder, reminderSendsSms, reminderTexts } from "@/lib/portal-reminders";
import { portalEnteredAt } from "@/lib/applicant-funnel";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

/**
 * Portal-Erinnerungen für Bewerber mit Konto bis zum fertigen Onboarding:
 * nach 24 h Mail + SMS, nach 72 h und 120 h nur noch Mail (Text je nach fehlendem Schritt). Freigeschaltete Mitarbeiter bekommen keine.
 * Aufruf per Crontab (alle 15 Min.) mit ?key=CRON_SECRET. Nur 8–21 Uhr deutscher Zeit.
 */
export const Route = createFileRoute("/api/public/portal-reminders-cron")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const expected = (process.env["CRON_SECRET"] ?? "").trim();
        const url = new URL(request.url);
        const provided = (url.searchParams.get("key") ?? request.headers.get("x-cron-secret") ?? "").trim();
        if (!expected || provided !== expected) return json({ ok: false, error: "Unauthorized" }, 401);
        if (!isReminderHour(getBerlinHour())) return json({ ok: true, skipped: "quiet_hours" });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendCompanySms } = await import("@/lib/sms.server");
        const { sendPortalMail } = await import("@/lib/portal-mail.server");
        const { loadPersonContext } = await import("@/lib/portal-notify.server");
        const sb = supabaseAdmin as any;
        const since = new Date(Date.now() - 60 * 24 * 3_600_000).toISOString();

        const { data: profiles, error } = await sb.from("profiles")
          .select("user_id, created_at, last_seen_at, contract_signed_at, status, tenant_id, full_name")
          .not("tenant_id", "is", null)
          .eq("status", "registriert")
          .gte("created_at", since)
          .limit(400);
        if (error) return json({ ok: false, error: error.message }, 500);

        const ids = (profiles ?? []).map((p: any) => p.user_id);
        if (!ids.length) return json({ ok: true, sent: 0 });
        const [{ data: logs }, { data: kyc }] = await Promise.all([
          sb.from("portal_reminder_log").select("user_id, kind, sent_at").in("user_id", ids),
          sb.from("kyc_verifications").select("user_id, status").in("user_id", ids),
        ]);
        const sentBy = new Map<string, Map<string, string>>();
        for (const l of logs ?? []) {
          if (!sentBy.has(l.user_id)) sentBy.set(l.user_id, new Map());
          sentBy.get(l.user_id)!.set(l.kind, l.sent_at);
        }
        const idOk = new Set((kyc ?? []).filter((k: any) => k.status && !["nicht_gestartet", "abgelehnt"].includes(String(k.status))).map((k: any) => k.user_id));

        let sent = 0;
        const MAX_PER_RUN = 60;
        for (const p of profiles ?? []) {
          if (sent >= MAX_PER_RUN) break;
          const log = sentBy.get(p.user_id) ?? new Map<string, string>();
          const kind = nextPortalReminder({
            now: new Date(),
            accountCreatedAt: p.created_at,
            lastSeenAt: portalEnteredAt(p.created_at, p.last_seen_at),
            contractSignedAt: p.contract_signed_at,
            idUploaded: idOk.has(p.user_id),
            status: String(p.status),
            alreadySent: new Set(log.keys()),
          });
          if (!kind) continue;
          // Erst sperren, dann senden: so geht keine Erinnerung doppelt raus.
          const { error: lockErr } = await sb.from("portal_reminder_log").insert({ user_id: p.user_id, kind });
          if (lockErr) continue;
          const ctx = await loadPersonContext(sb, p.user_id);
          if (!ctx) continue;
          const first = String(p.full_name ?? "").split(/\s+/)[0] ?? "";
          const link = `${ctx.base}/login`;
          const t = reminderTexts(kind, { company: ctx.company, loginUrl: link, firstName: first, contractSigned: !!p.contract_signed_at });
          await sendPortalMail({
            to: ctx.email, fullName: p.full_name ?? "", tenantId: p.tenant_id, link,
            subject: t.subject, headline: t.subject, intro: t.mail, buttonLabel: t.button,
            requestId: `portal-reminder-${p.user_id}-${kind}`,
          }).catch(() => null);
          if (reminderSendsSms(kind) && t.sms) {
            await sendCompanySms(sb, { tenantId: p.tenant_id, userId: p.user_id, phone: ctx.profile.phone, kind, text: t.sms }).catch(() => null);
          }
          sent++;
        }
        return json({ ok: true, sent });
      },
    },
  },
});
