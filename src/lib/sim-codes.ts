// Regeln für das SMS-Nummern-Modul (Anosim): Code aus einer SMS lesen, Chat-Text bauen,
// entscheiden, ob eine SMS an den Mitarbeiter weitergeht. Rein und ohne Datenbank –
// getestet in src/test/sim-codes.test.ts.

const KEYWORD = /(?:code|pin|tan|otp|kennwort|passwort|password|passcode)[^\d\n]{0,30}?(\d(?:[\d \-]{2,9})\d)/i;

/** Liest den Bestätigungscode (4–8 Ziffern) aus dem SMS-Text; null, wenn keiner erkennbar ist. */
export function extractSmsCode(body: string | null | undefined): string | null {
  const text = String(body ?? "");
  const near = text.match(KEYWORD);
  if (near?.[1]) {
    const digits = near[1].replace(/\D/g, "");
    if (digits.length >= 4 && digits.length <= 8) return digits;
  }
  const plain = text.match(/(?<![\d+])\d{4,8}(?!\d)/);
  if (plain) return plain[0];
  const split = text.match(/(?<!\d)(\d{3})[ \-](\d{3})(?!\d)/);
  if (split?.[1] && split[2]) return `${split[1]}${split[2]}`;
  return null;
}

/** Nachricht, die der Mitarbeiter im Chat sieht. Beginnt immer mit 🔐 (zählt nicht als Admin-Antwort). */
export function buildCodeChatMessage(sms: { body: string; sender: string }): string {
  const code = extractSmsCode(sms.body);
  const sender = sms.sender.trim();
  const text = sms.body.replace(/\s+/g, " ").trim().slice(0, 500);
  const head = code ? `🔐 Dein SMS-Code: ${code}` : "🔐 Neue SMS für deinen Auftrag";
  return [head, sender ? `Absender: ${sender}` : "", text ? `Text: „${text}“` : ""].filter(Boolean).join("\n");
}

/** Spielraum, weil der Anbieter die SMS-Zeit ohne Zeitzone liefern kann. */
export const FORWARD_TOLERANCE_MS = 3 * 60 * 60 * 1000;

/**
 * Eine SMS geht nur dann in den Chat, wenn sie gerade neu gespeichert wurde und
 * nicht aus der Zeit vor der Zuweisung stammt (alte Codes gehören dem Vorgänger).
 */
export function shouldForwardSms(i: { isNew: boolean; smsAt: string | null; assignedAt: string | null }): boolean {
  if (!i.isNew || !i.assignedAt) return false;
  const assigned = Date.parse(i.assignedAt);
  if (Number.isNaN(assigned)) return false;
  const at = i.smsAt ? Date.parse(i.smsAt) : NaN;
  if (Number.isNaN(at)) return true;
  return at >= assigned - FORWARD_TOLERANCE_MS;
}

/** Telefonnummern vergleichen wir über die letzten 10 Ziffern (Formate mit/ohne Ländervorwahl). */
export function phoneMatchKey(phone: string | null | undefined): string {
  return String(phone ?? "").replace(/\D/g, "").slice(-10);
}

/** Einheitliche Schreibweise beim Speichern: +49…, nur Ziffern nach dem Plus. */
export function normalizeSimNumber(input: string): string {
  const digits = input.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
  if (!digits.replace(/\D/g, "")) return "";
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.startsWith("0")) return `+49${digits.slice(1)}`;
  return `+${digits}`;
}

export type SimNumberState = "frei" | "vergeben" | "abgelaufen" | "inaktiv";

/** Zustand einer Nummer für die Übersicht. */
export function simNumberState(i: { isActive: boolean; expiresAt: string | null; assigned: boolean; now?: number }): SimNumberState {
  if (!i.isActive) return "inaktiv";
  if (i.expiresAt && Date.parse(i.expiresAt) < (i.now ?? Date.now())) return "abgelaufen";
  return i.assigned ? "vergeben" : "frei";
}

/**
 * Anosim-Freigabelink einer einzelnen Nummer (…/orderbookingshare?token=…). Akzeptiert den
 * ganzen Link oder nur das Token; null, wenn keines erkennbar ist.
 */
export function parseAnosimShareToken(input: string | null | undefined): string | null {
  const text = String(input ?? "").trim();
  if (!text) return null;
  const fromLink = text.match(/[?&]token=([A-Za-z0-9_-]{6,80})(?:[&#]|$)/i);
  if (fromLink?.[1]) return fromLink[1];
  if (/^https?:/i.test(text) || text.includes("/")) return null;
  return /^[A-Za-z0-9_-]{6,80}$/.test(text) ? text : null;
}

const SHARE_PREFIX = "share:";

/** So liegt ein Freigabelink im Zugangsfeld der Nummer – unterscheidbar vom Konto-Schlüssel. */
export function storeAnosimShareToken(token: string): string {
  return `${SHARE_PREFIX}${token}`;
}

export type AnosimAccess = { kind: "share"; token: string } | { kind: "account"; key: string };

/** Liest das gespeicherte Zugangsfeld: Freigabelink einer Nummer oder Schlüssel des ganzen Kontos. */
export function anosimAccess(stored: string | null | undefined): AnosimAccess | null {
  const value = String(stored ?? "").trim();
  if (!value) return null;
  if (value.startsWith(SHARE_PREFIX)) {
    const token = value.slice(SHARE_PREFIX.length).trim();
    return token ? { kind: "share", token } : null;
  }
  return { kind: "account", key: value };
}
