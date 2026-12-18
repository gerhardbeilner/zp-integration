// Admin-Verwaltung der Anosim-Nummern: anlegen, einem Mitarbeiter zuweisen, freigeben.
// Der Anosim-Schlüssel verlässt den Server nie – die Oberfläche sieht nur, ob einer hinterlegt ist.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { anosimAccess, normalizeSimNumber, parseAnosimShareToken, simNumberState, storeAnosimShareToken, type SimNumberState } from "./sim-codes";

async function adminDb(ctx: { supabase: any; userId: string }) {
  const { data: ok, error } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (error) throw new Error(error.message);
  if (!ok) throw new Error("Nur für Administratoren.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export interface SimNumberRow {
  id: string;
  label: string;
  phoneNumber: string;
  hasApiKey: boolean;
  /** Über einen Anosim-Freigabelink angelegt: Nummer und Laufzeit kommen von Anosim. */
  viaLink: boolean;
  isActive: boolean;
  expiresAt: string | null;
  state: SimNumberState;
  lastTestOk: boolean | null;
  lastTestNote: string | null;
  assignment: { userId: string; name: string; note: string; assignedAt: string } | null;
  messages: { id: string; from: string; body: string; at: string }[];
}

export const listSimNumbers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ numbers: SimNumberRow[]; hasSharedKey: boolean }> => {
    const db = await adminDb(context);
    const { data: channels, error } = await db
      .from("sms_channels")
      .select("id, label, phone_number, api_key, is_active, expires_at, last_test_ok, last_test_note, created_at")
      .eq("provider", "anosim")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const list = (channels ?? []) as any[];
    const ids = list.map((c) => c.id as string);
    if (ids.length === 0) return { numbers: [], hasSharedKey: false };

    const [{ data: assigns }, { data: msgs }] = await Promise.all([
      db.from("sms_assignments").select("sms_channel_id, user_id, note, assigned_at").in("sms_channel_id", ids).eq("is_active", true).order("assigned_at", { ascending: false }),
      db.from("sms_messages").select("id, channel_id, from_number, body, created_at").in("channel_id", ids).eq("direction", "inbound").order("created_at", { ascending: false }).limit(200),
    ]);
    const assignList = (assigns ?? []) as any[];
    const userIds = [...new Set(assignList.map((a) => a.user_id as string))];
    const { data: profiles } = userIds.length
      ? await db.from("profiles").select("user_id, full_name").in("user_id", userIds)
      : { data: [] };
    const nameOf = new Map<string, string>(((profiles ?? []) as any[]).map((p) => [p.user_id as string, String(p.full_name ?? "")]));

    const numbers = list.map((c): SimNumberRow => {
      const a = assignList.find((x) => x.sms_channel_id === c.id) ?? null;
      return {
        id: c.id,
        label: String(c.label ?? ""),
        phoneNumber: String(c.phone_number ?? ""),
        hasApiKey: !!anosimAccess(c.api_key),
        viaLink: anosimAccess(c.api_key)?.kind === "share",
        isActive: !!c.is_active,
        expiresAt: c.expires_at ?? null,
        state: simNumberState({ isActive: !!c.is_active, expiresAt: c.expires_at ?? null, assigned: !!a }),
        lastTestOk: c.last_test_ok ?? null,
        lastTestNote: c.last_test_note ?? null,
        assignment: a ? { userId: a.user_id, name: nameOf.get(a.user_id) || "Unbekannt", note: String(a.note ?? ""), assignedAt: a.assigned_at } : null,
        messages: ((msgs ?? []) as any[]).filter((m) => m.channel_id === c.id).slice(0, 5)
          .map((m) => ({ id: m.id, from: String(m.from_number ?? ""), body: String(m.body ?? ""), at: m.created_at })),
      };
    });
    return { numbers, hasSharedKey: list.some((c) => anosimAccess(c.api_key)?.kind === "account") };
  });

export const saveSimNumber = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    id: z.string().uuid().optional(),
    label: z.string().trim().max(80),
    /** Anosim-Freigabelink oder dessen Token; ersetzt Nummer, Schlüssel und Laufzeit. */
    shareLink: z.string().trim().max(400).optional(),
    phoneNumber: z.string().trim().max(30).optional(),
    apiKey: z.string().trim().max(200).optional(),
    expiresAt: z.string().trim().max(40).nullable().optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context);
    const patch: Record<string, unknown> = { label: data.label, provider: "anosim", updated_at: new Date().toISOString() };
    let phone: string;

    if (data.shareLink) {
      const token = parseAnosimShareToken(data.shareLink);
      if (!token) return { ok: false as const, error: "Das ist kein Anosim-Link. Bitte den ganzen Link aus Anosim einfügen." };
      const { fetchAnosimShare } = await import("./sms-poll.server");
      const shared = await fetchAnosimShare(token);
      if (!shared.ok) {
        console.error("[sim] Freigabelink:", shared.error);
        return { ok: false as const, error: "Anosim kennt diesen Link nicht oder ist gerade nicht erreichbar." };
      }
      phone = normalizeSimNumber(shared.number);
      patch["phone_number"] = phone;
      patch["api_key"] = storeAnosimShareToken(token);
      patch["expires_at"] = shared.endDate;
    } else {
      phone = normalizeSimNumber(data.phoneNumber ?? "");
      if (phone.replace(/\D/g, "").length < 7) return { ok: false as const, error: "Bitte den Anosim-Link oder eine gültige Telefonnummer eintragen." };
      let apiKey = (data.apiKey ?? "").trim();
      if (!apiKey && !data.id) {
        // Ein Anosim-Konto, viele Nummern: ohne Eingabe gilt der zuletzt hinterlegte Konto-Schlüssel.
        const { data: prev } = await db.from("sms_channels").select("api_key").eq("provider", "anosim").not("api_key", "is", null).order("created_at", { ascending: false }).limit(50);
        const found = ((prev ?? []) as any[]).map((r) => anosimAccess(r.api_key)).find((x) => x?.kind === "account");
        apiKey = found?.kind === "account" ? found.key : "";
        if (!apiKey) return { ok: false as const, error: "Bitte den Anosim-API-Schlüssel eintragen." };
      }
      const expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
      patch["phone_number"] = phone;
      // Bei einer Link-Nummer kommt die Laufzeit von Anosim und bleibt unangetastet.
      if (data.expiresAt !== undefined) patch["expires_at"] = expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt.toISOString() : null;
      if (apiKey) patch["api_key"] = apiKey;
    }

    const { data: same } = await db.from("sms_channels").select("id").eq("provider", "anosim").eq("phone_number", phone).limit(1);
    const existingId = (same as any[] | null)?.[0]?.id as string | undefined;
    if (existingId && existingId !== data.id) return { ok: false as const, error: `Die Nummer ${phone} ist bereits angelegt.` };

    const res = data.id
      ? await db.from("sms_channels").update(patch).eq("id", data.id)
      : await db.from("sms_channels").insert({ ...patch, is_active: true });
    if (res.error) return { ok: false as const, error: res.error.message };

    if (data.shareLink) {
      // Vorhandene SMS gleich holen, damit die Karte nicht leer startet (ohne Zuweisung geht nichts in einen Chat).
      const { runSmsPoll } = await import("./sms-poll.server");
      await runSmsPoll().catch(() => null);
    }
    return { ok: true as const, phoneNumber: phone };
  });

export const setSimNumberActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), active: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context);
    const now = new Date().toISOString();
    const { error } = await db.from("sms_channels").update({ is_active: data.active, updated_at: now }).eq("id", data.id);
    if (error) throw new Error(error.message);
    // Eine stillgelegte Nummer gehört niemandem mehr.
    if (!data.active) await db.from("sms_assignments").update({ is_active: false, updated_at: now }).eq("sms_channel_id", data.id).eq("is_active", true);
    return { ok: true };
  });

export const assignSimNumber = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    channelId: z.string().uuid(),
    userId: z.string().uuid(),
    note: z.string().trim().max(200).optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context);
    const { data: ch } = await db.from("sms_channels").select("id, is_active, expires_at").eq("id", data.channelId).maybeSingle();
    if (!ch) return { ok: false as const, error: "Nummer nicht gefunden." };
    if (simNumberState({ isActive: !!ch.is_active, expiresAt: ch.expires_at ?? null, assigned: false }) !== "frei") {
      return { ok: false as const, error: "Diese Nummer ist inaktiv oder abgelaufen." };
    }
    const { data: profile } = await db.from("profiles").select("user_id, is_blocked").eq("user_id", data.userId).maybeSingle();
    if (!profile) return { ok: false as const, error: "Mitarbeiter nicht gefunden." };
    if (profile.is_blocked) return { ok: false as const, error: "Dieses Konto ist gesperrt." };

    // Erst alles Vorhandene abholen: Codes von vorher gehören nicht dem neuen Mitarbeiter.
    const { runSmsPoll } = await import("./sms-poll.server");
    await runSmsPoll().catch(() => null);

    const now = new Date().toISOString();
    // Eine Nummer gehört immer nur einer Person.
    await db.from("sms_assignments").update({ is_active: false, updated_at: now }).eq("sms_channel_id", data.channelId).eq("is_active", true);
    const { error } = await db.from("sms_assignments").upsert(
      { user_id: data.userId, sms_channel_id: data.channelId, is_active: true, assigned_at: now, assigned_by: context.userId, note: data.note ?? "", updated_at: now },
      { onConflict: "user_id,sms_channel_id" },
    );
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const releaseSimNumber = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ channelId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context);
    const { error } = await db.from("sms_assignments").update({ is_active: false, updated_at: new Date().toISOString() }).eq("sms_channel_id", data.channelId).eq("is_active", true);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const searchSimEmployees = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ q: z.string().trim().max(80) }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context);
    let q = db.from("profiles").select("user_id, full_name, status, is_blocked").eq("status", "angenommen").order("full_name", { ascending: true }).limit(20);
    const term = data.q.replace(/[%,()]/g, " ").trim();
    if (term) q = q.ilike("full_name", `%${term}%`);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return ((rows ?? []) as any[]).filter((p) => !p.is_blocked).map((p) => ({ userId: p.user_id as string, name: String(p.full_name ?? "") || "Ohne Namen" }));
  });

/** Prüft den hinterlegten Zugang einer Nummer (Freigabelink oder Konto-Schlüssel). */
export const testSimNumber = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context);
    const { data: ch } = await db.from("sms_channels").select("api_key").eq("id", data.id).maybeSingle();
    const access = anosimAccess(ch?.api_key);
    const { fetchAnosimShare, fetchAnosimSms } = await import("./sms-poll.server");
    let ok = false;
    let note = "Kein Zugang hinterlegt.";
    const patch: Record<string, unknown> = {};
    if (access?.kind === "share") {
      const res = await fetchAnosimShare(access.token);
      ok = res.ok;
      if (res.ok) {
        note = `Verbindung in Ordnung, ${res.list.length} SMS auf dieser Nummer`;
        if (res.endDate) patch["expires_at"] = res.endDate;
      } else {
        note = "Anosim kennt den Link nicht mehr oder ist nicht erreichbar.";
        console.error("[sim] Test fehlgeschlagen:", res.error);
      }
    } else if (access?.kind === "account") {
      const res = await fetchAnosimSms(access.key);
      ok = res.ok;
      note = res.ok ? `Verbindung in Ordnung, ${res.list.length} SMS im Anosim-Konto` : "Anosim hat den Schlüssel abgelehnt oder ist nicht erreichbar.";
      if (!res.ok) console.error("[sim] Test fehlgeschlagen:", res.error);
    }
    await db.from("sms_channels").update({ ...patch, last_test_at: new Date().toISOString(), last_test_ok: ok, last_test_note: note }).eq("id", data.id);
    return { ok, note };
  });

export const pollSimNumbersNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await adminDb(context);
    const { runSmsPoll } = await import("./sms-poll.server");
    const r = await runSmsPoll();
    if (r.errors.length) console.error("[sim] Abruf:", r.errors.join(" | "));
    return { newMessages: r.new, forwarded: r.forwarded, failed: r.errors.length > 0 };
  });
