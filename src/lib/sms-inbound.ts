/** Reine Regeln für eingehende SMS (testbar, ohne Server-Abhängigkeiten). */
const STOP_WORDS = ["stop", "stopp", "abmelden", "abbestellen", "unsubscribe", "ende"];

/** Abmeldung, wenn die SMS nur aus einem Stop-Wort besteht. */
export function isOptOutMessage(body: string | null | undefined): boolean {
  const w = (body ?? "").trim().toLowerCase().replace(/[.!]+$/, "");
  return STOP_WORDS.includes(w);
}

/** Letzte 9 Ziffern: gleicht unterschiedlich gespeicherte Nummern ab (0151…, +49151…, 0049151…). */
export function phoneTail(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d.slice(-9) : null;
}

/** Hinweis, der an ausgehende SMS angehängt wird, wenn die Firma eine Empfangsnummer hat. */
export function replyHint(replyNumber: string | null | undefined): string {
  return replyNumber ? `\nAntworten an: ${replyNumber}` : "";
}
