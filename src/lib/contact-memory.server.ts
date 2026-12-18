// Gedächtnis pro Person („Was wir wissen“): eine kurze Notiz je Bewerber/Mitarbeiter,
// die vor jedem KI-Vorschlag mit allem Neuen aus Chat UND Postfach fortgeschrieben wird.
import { normalizeMailAddress } from "./lead-mailing";
import { formatMemoryEvents, type MemoryEvent } from "./reply-context";
import { updateContactMemoryServer } from "./ai-reply-engine.server";

/** Ein Schlüssel pro Person: die E-Mail, wenn bekannt, sonst das Portal-Konto. */
export function contactMemoryKey(email: string | null | undefined, userId: string | null | undefined): string {
  const mail = (email ?? "").trim();
  if (mail) return normalizeMailAddress(mail);
  return userId ? `user:${userId}` : "";
}

const list = (res: { data?: unknown } | null | undefined): any[] => (Array.isArray(res?.data) ? (res!.data as any[]) : []);

/**
 * Liest die Notiz, holt alle Nachrichten seit der letzten Aktualisierung aus beiden Kanälen
 * und schreibt die Notiz fort. Schlägt etwas fehl, bleibt die bisherige Notiz gültig.
 */
export async function refreshContactMemory(
  db: any,
  who: { email?: string | null; userId?: string | null },
): Promise<string> {
  const key = contactMemoryKey(who.email, who.userId);
  if (!key) return "";
  let summary = "";
  try {
    const { data: row } = await db.from("contact_memories").select("summary, updated_at").eq("peer_key", key).maybeSingle();
    summary = String(row?.summary ?? "");
    const since: string | null = row?.updated_at ?? null;

    let chatQ = who.userId
      ? db.from("chat_messages").select("sender_id, message, created_at, is_system")
          .or(`sender_id.eq.${who.userId},receiver_id.eq.${who.userId}`)
          .order("created_at", { ascending: false }).limit(40)
      : null;
    if (chatQ && since) chatQ = chatQ.gt("created_at", since);
    const mail = (who.email ?? "").trim();
    let mailQ = mail
      ? db.from("lead_messages").select("direction, subject, body_text, created_at")
          .ilike("peer_email", normalizeMailAddress(mail))
          .order("created_at", { ascending: false }).limit(20)
      : null;
    if (mailQ && since) mailQ = mailQ.gt("created_at", since);

    const [chatRes, mailRes] = await Promise.all([chatQ, mailQ]);
    const events: MemoryEvent[] = [
      ...list(chatRes).filter((r) => r.message && !r.is_system).map((r): MemoryEvent => ({
        at: String(r.created_at), channel: "chat", fromContact: r.sender_id === who.userId, text: String(r.message),
      })),
      ...list(mailRes).map((r): MemoryEvent => ({
        at: String(r.created_at), channel: "mail", fromContact: r.direction === "in",
        text: `${r.subject ? `[${r.subject}] ` : ""}${String(r.body_text ?? "")}`,
      })),
    ];
    const text = formatMemoryEvents(events);
    if (!text) return summary;
    return (await updateContactMemoryServer(db, key, text)) || summary;
  } catch {
    return summary;
  }
}
