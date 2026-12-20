// KI-Antwortvorschlag für den Admin-Chat.
// Der Schreibstil wird automatisch aus den eigenen bisherigen Nachrichten
// erkannt – es muss nichts eingestellt oder gespeichert werden.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeMailAddress } from "@/lib/lead-mailing";
import { cleanPersonName } from "@/lib/support-chat";
import { anredeFromHistory, anredeFromOwnMessages, buildCorrectionBlock, buildOwnStyleBlock, pickStyleSamples, resolveAnrede } from "@/lib/reply-context";

/** Vorschläge enthalten den Stand fremder Personen – nur für Administratoren. */
async function assertAdmin(supabase: any, userId: string) {
  const { data: ok } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!ok) throw new Error("Nur für Administratoren.");
}

const refineSchema = z.enum(["shorter", "longer", "formal", "casual", "followup"]).optional();

export const getAiSuggestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    userId: z.string(),
    lastMessage: z.string().max(4000).default(""),
    context: z.array(z.object({ role: z.string(), content: z.string() })).optional(),
    teamLeaderName: z.string().max(200).optional(),
    instruction: z.string().max(2000).optional(),
    snippetBody: z.string().max(2000).optional(),
    currentDraft: z.string().max(4000).optional(),
    refine: refineSchema,
  }).parse(data))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertAdmin(db, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adminDb = supabaseAdmin as any;
    const { generateHumanReply } = await import("./ai-reply-engine.server");
    const { refreshContactMemory } = await import("./contact-memory.server");

    // Der Name steht in der Anweisung an die KI: nur ein kurzer Personenname, keine Sätze oder Zeilen.
    const recruiterName = cleanPersonName(data.teamLeaderName) || "Teamleiter";

    // Stilquelle: wie du selbst schreibst – zuerst an genau diese Person, dann allgemein.
    const [{ data: own }, { data: general }] = await Promise.all([
      db.from("chat_messages").select("message, is_system").eq("sender_id", context.userId).eq("receiver_id", data.userId)
        .order("created_at", { ascending: false }).limit(40),
      db.from("chat_messages").select("message, is_system").eq("sender_id", context.userId)
        .order("created_at", { ascending: false }).limit(60),
    ]);
    const texts = (list: any[] | null) => (list ?? []).filter((m) => !m.is_system).map((m) => String(m.message ?? ""));
    const personSamples = pickStyleSamples(texts(own as any[]), 8);
    const samples = pickStyleSamples([...personSamples, ...texts(general as any[])], 12);

    // Vollständiger Chat-Verlauf (bis 60 Nachrichten) serverseitig laden.
    const { data: chatRows } = await adminDb
      .from("chat_messages")
      .select("sender_id, message, created_at")
      .or(`sender_id.eq.${data.userId},receiver_id.eq.${data.userId}`)
      .order("created_at", { ascending: false })
      .limit(60);
    const history: Array<{ role: "user" | "assistant"; text: string; ts?: string }> = ((chatRows ?? []) as any[])
      .reverse()
      .filter((r) => r.message)
      .map((r) => ({
        role: r.sender_id === data.userId ? "user" : "assistant",
        text: String(r.message),
        ts: r.created_at,
      }));

    // Stand der Person im Bewerbungsweg + Firmen-Wissen – frisch vor jeder Generierung.
    const { loadReplyContext } = await import("./reply-context.server");
    const ctx = await loadReplyContext(adminDb, { userId: data.userId });
    const peerEmail = ctx.email;
    const companyName = ctx.companyName;
    const faqBlock = ctx.faqBlock;
    // Anrede: so wie du mit dieser Person schreibst, sonst dein allgemeiner Stil, erst dann die Firma.
    const ownAnrede = anredeFromOwnMessages(personSamples) ?? anredeFromOwnMessages(samples);
    const anrede = resolveAnrede(ctx.tenantStyle, ownAnrede);

    // Deine Änderungen an früheren Vorschlägen – die zu dieser Person zuerst.
    const { data: corrections } = await db
      .from("ai_style_corrections")
      .select("suggestion, final_text, target_user_id")
      .eq("author_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(20);
    const corr = ((corrections ?? []) as any[]).map((c) => ({ suggestion: String(c.suggestion ?? ""), finalText: String(c.final_text ?? ""), mine: c.target_user_id === data.userId }));
    const correctionBlock = buildCorrectionBlock([...corr.filter((c) => c.mine), ...corr.filter((c) => !c.mine)]);

    // Gedächtnis zu dieser Person: vor dem Vorschlag mit allem Neuen aus Chat und Postfach fortschreiben.
    const memorySummary = await refreshContactMemory(adminDb, { email: peerEmail, userId: data.userId });
    const styleBlock = buildOwnStyleBlock(samples, "chat");

    try {
      const suggestion = await generateHumanReply({
        channel: "chat",
        recruiterName,
        companyName,
        anrede,
        styleBlock,
        personContext: ctx.statusBlock,
        teamNotes: ctx.teamNotes,
        memorySummary,
        faqBlock,
        correctionBlock,
        history,
        instruction: data.instruction,
        snippetBody: data.snippetBody,
        currentDraft: data.currentDraft,
        refine: data.refine,
      });
      return { suggestion: suggestion.trim(), style: anrede };
    } catch (e: any) {
      console.error("[AI Suggestion] Error:", e);
      return { suggestion: "", style: anrede, error: "Vorschlag konnte nicht erstellt werden." };
    }
  });

/** Professioneller KI-Antwortentwurf für das Postfach (voller Mail- + Chat-Kontext + Erinnerung). */
export const getMailAiSuggestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    peer: z.string().min(3),
    tenantId: z.string().uuid().nullable().optional(),
    applicationId: z.string().uuid().nullable().optional(),
    profileId: z.string().uuid().nullable().optional(),
    instruction: z.string().max(2000).optional(),
    snippetBody: z.string().max(2000).optional(),
    currentDraft: z.string().max(6000).optional(),
    refine: refineSchema,
  }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adminDb = supabaseAdmin as any;
    const { generateHumanReply } = await import("./ai-reply-engine.server");
    const peer = normalizeMailAddress(data.peer);

    const { refreshContactMemory } = await import("./contact-memory.server");
    const [{ data: mailRows }, { data: ownMails }, { data: corrRows }] = await Promise.all([
      adminDb.from("lead_messages").select("direction, subject, body_text, created_at").ilike("peer_email", peer).order("created_at", { ascending: false }).limit(40),
      // Stilquelle fürs Postfach: deine zuletzt gesendeten Antworten (keine Massen- oder Lead-Mails).
      adminDb.from("lead_messages").select("body_text, peer_email").eq("direction", "out").in("kind", ["employee", "other"]).order("created_at", { ascending: false }).limit(40),
      adminDb.from("ai_style_corrections").select("suggestion, final_text").eq("author_id", context.userId).order("created_at", { ascending: false }).limit(8),
    ]);

    const history = ((mailRows ?? []) as any[]).reverse().map((m) => ({
      role: (m.direction === "in" ? "user" : "assistant") as "user" | "assistant",
      text: `${m.subject ? `[Betreff: ${m.subject}] ` : ""}${String(m.body_text ?? "")}`,
      ts: m.created_at,
    }));

    // Stand der Person im Bewerbungsweg + Firmen-Wissen – frisch vor jeder Generierung.
    const { loadReplyContext } = await import("./reply-context.server");
    const ctx = await loadReplyContext(adminDb, {
      email: peer, tenantId: data.tenantId ?? null, applicationId: data.applicationId ?? null, profileId: data.profileId ?? null,
    });
    const companyName = ctx.companyName;
    const ownTexts = ((ownMails ?? []) as any[]).filter((m) => m.body_text);
    const toPeer = ownTexts.filter((m) => String(m.peer_email ?? "").toLowerCase() === peer).map((m) => String(m.body_text));
    const samples = pickStyleSamples([...toPeer, ...ownTexts.map((m) => String(m.body_text))], 6);
    // Anrede: wie du dieser Person bisher geschrieben hast, sonst wie sie schreibt, erst dann die Firma.
    const anrede = resolveAnrede(
      ctx.tenantStyle,
      anredeFromOwnMessages(toPeer) ?? anredeFromHistory(history.map((h) => h.text).join(" ")) ?? anredeFromOwnMessages(samples),
    );
    const faqBlock = ctx.faqBlock;
    const correctionBlock = buildCorrectionBlock(((corrRows ?? []) as any[]).map((c) => ({ suggestion: String(c.suggestion ?? ""), finalText: String(c.final_text ?? "") })));
    const memorySummary = await refreshContactMemory(adminDb, { email: peer, userId: ctx.userId });

    try {
      const suggestion = await generateHumanReply({
        channel: "mail",
        recruiterName: "Teamleitung",
        companyName,
        anrede,
        styleBlock: buildOwnStyleBlock(samples, "mail"),
        personContext: `E-Mail: ${peer}\n${ctx.statusBlock}`,
        teamNotes: ctx.teamNotes,
        memorySummary,
        faqBlock,
        correctionBlock,
        history,
        instruction: data.instruction,
        snippetBody: data.snippetBody,
        currentDraft: data.currentDraft,
        refine: data.refine,
      });
      return { suggestion: suggestion.trim() };
    } catch (e: any) {
      console.error("[Mail AI Suggestion] Error:", e);
      return { suggestion: "", error: "Entwurf konnte nicht erstellt werden." };
    }
  });

/** Merkt sich still, wie du den Vorschlag angepasst hast. */
export const logAiCorrection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    targetUserId: z.string().uuid().nullable(),
    suggestion: z.string().max(6000),
    finalText: z.string().max(6000),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const a = data.suggestion.trim();
    const b = data.finalText.trim();
    if (!a || !b || a === b) return { ok: true, stored: false };
    const db = context.supabase as any;
    await db.from("ai_style_corrections").insert({
      author_id: context.userId,
      target_user_id: data.targetUserId,
      suggestion: a,
      final_text: b,
    });
    return { ok: true, stored: true };
  });
