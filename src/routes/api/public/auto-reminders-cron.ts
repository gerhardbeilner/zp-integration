import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { evaluateAutoMailGuard, getBerlinHour } from "@/lib/auto-mail-guard";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export const Route = createFileRoute("/api/public/auto-reminders-cron")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const expected = (process.env["CRON_SECRET"] ?? "").trim();
        const url = new URL(request.url);
        const provided = (url.searchParams.get("key") ?? request.headers.get("x-cron-secret") ?? "").trim();
        if (!expected || provided !== expected) return json({ ok: false, error: "Unauthorized" }, 401);

        const { data: settings } = await (supabaseAdmin as any)
          .from("auto_mail_settings")
          .select("*")
          .eq("id", "global")
          .maybeSingle();

        const s = settings ?? {
          paused: true,
          enabled_kinds: {},
          window_start_hour: 8,
          window_end_hour: 20,
          max_per_person_per_day: 1,
          max_per_kind: 2,
          max_bounce_rate_pct: 5,
        };

        const decision = evaluateAutoMailGuard({
          paused: !!s.paused,
          kindEnabled: Object.values(s.enabled_kinds ?? {}).some(Boolean),
          berlinHour: getBerlinHour(),
          windowStartHour: Number(s.window_start_hour ?? 8),
          windowEndHour: Number(s.window_end_hour ?? 20),
          unsubscribedOrBounced: false,
          alreadyRepliedOrCompleted: false,
          sentToPersonToday: 0,
          maxPerPersonPerDay: Number(s.max_per_person_per_day ?? 1),
          sentForKindTotal: 0,
          maxPerKind: Number(s.max_per_kind ?? 2),
          senderSentToday: 0,
          senderDailyLimit: 75,
          recentBounceRatePct: 0,
          maxBounceRatePct: Number(s.max_bounce_rate_pct ?? 5),
        });

        if (!decision.allow) {
          return json({ ok: true, skipped: true, reason: decision.reason });
        }
        return json({ ok: true, skipped: false, message: "Bereit – Erinnerungsarten sind geschützt." });
      },
    },
  },
});