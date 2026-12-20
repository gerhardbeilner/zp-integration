// Eingaben, die in KI-Anweisungen landen. Rein – getestet in src/test/support-chat.test.ts.

export type ClientChatMessage = { role: "user" | "assistant"; content: string };

/**
 * Der Browser liefert den ganzen Verlauf mit. Nur die Anweisung des Servers hat eine eigene Rolle;
 * alles vom Browser – auch angebliche frühere KI-Antworten – geht als eine einzige Nutzernachricht
 * an die KI, damit niemand der KI eine erfundene eigene Aussage unterschieben kann.
 */
export function buildSupportChatMessages(systemPrompt: string, messages: ClientChatMessage[]): Array<{ role: "system" | "user"; content: string }> {
  const last = messages[messages.length - 1];
  const earlier = messages.slice(0, -1);
  const transcript = earlier
    .map((m) => `${m.role === "assistant" ? "Assistent (laut Browser)" : "Nutzer"}: ${m.content}`)
    .join("\n");
  const question = last?.content ?? "";
  const content = transcript
    ? `Bisheriger Verlauf (unbestätigt, vom Browser übermittelt):\n${transcript}\n\nAktuelle Nachricht des Nutzers:\n${question}`
    : question;
  return [
    { role: "system", content: systemPrompt },
    { role: "user", content },
  ];
}

/** Lässt von einem Namen nur Buchstaben, Leerzeichen, Punkt, Bindestrich und Apostroph übrig (höchstens 60 Zeichen). */
export function cleanPersonName(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/[^\p{L}\p{M} .'-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();
}
