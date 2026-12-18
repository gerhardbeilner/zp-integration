// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  anredeFromHistory, buildFaqBlock, buildStatusBlock, buildStyleRules, findBannedPhrases, normalizeFaqEntries,
  removeBannedSentences, resolveAnrede, anredeFromOwnMessages, pickStyleSamples, buildOwnStyleBlock, buildCorrectionBlock, formatMemoryEvents,
} from "@/lib/reply-context";
import { onboardingPosition } from "@/lib/onboarding-position";
import { resolveAiModel, AI_MODEL } from "@/lib/interview-engine.server";

describe("KI-Antworten: verbotene Floskeln", () => {
  it("erkennt die Floskeln aus der Negativ-Liste", () => {
    expect(findBannedPhrases("Sehr gerne helfe ich Ihnen dabei weiter.")).toContain("Sehr gerne helfe ich Ihnen dabei");
    expect(findBannedPhrases("Ich bin eine KI und kann das nicht.")).toContain("Ich bin eine KI");
    expect(findBannedPhrases("Vielen Dank für Ihre Nachricht.")).toContain("Vielen Dank für Ihre Nachricht");
    expect(findBannedPhrases("Zögern Sie nicht, sich zu melden.")).toContain("Zögern Sie nicht");
  });
  it("lässt direkte Sätze in Ruhe", () => {
    expect(findBannedPhrases("Ihr Vertrag liegt im Portal unter „Vertrag“. Ein Klick auf „Unterschreiben“ genügt.")).toEqual([]);
  });
  it("streicht Floskel-Sätze und behält den Inhalt", () => {
    const out = removeBannedSentences("Vielen Dank für Ihre Nachricht. Ihr Vertrag liegt im Portal unter „Vertrag“ bereit. Zögern Sie nicht, sich zu melden.");
    expect(out).toBe("Ihr Vertrag liegt im Portal unter „Vertrag“ bereit.");
    expect(findBannedPhrases(out)).toEqual([]);
  });
  it("gibt nie eine leere Antwort zurück", () => {
    expect(removeBannedSentences("Sehr gerne helfe ich Ihnen dabei.")).toBe("Sehr gerne helfe ich Ihnen dabei.");
  });
  it("nennt die Negativ-Liste und die Anrede im Prompt", () => {
    const rules = buildStyleRules("Du", "chat");
    expect(rules).toContain("„Du“");
    expect(rules).toContain("Ich bin eine KI");
    expect(rules).toContain("Sehr gerne helfe ich Ihnen dabei");
  });
});

describe("KI-Antworten: Anrede und Stil kommen aus dem eigenen Chat", () => {
  it("der eigene Schreibstil gewinnt gegen die Firmen-Einstellung", () => {
    expect(resolveAnrede("Sie-Form", "Du")).toBe("Du");
    expect(resolveAnrede("locker, per Du", "Sie")).toBe("Sie");
  });
  it("ohne eigene Nachrichten zählt die Firmen-Einstellung, sonst Sie", () => {
    expect(resolveAnrede("locker, per Du", null)).toBe("Du");
    expect(resolveAnrede("", null)).toBe("Sie");
  });
  it("liest die Anrede aus dem Verlauf", () => {
    expect(anredeFromHistory("Kannst du mir helfen?")).toBe("Du");
    expect(anredeFromHistory("Können Sie mir helfen?")).toBe("Sie");
    expect(anredeFromHistory("Hallo")).toBeNull();
  });
  it("erkennt die Anrede aus den eigenen Nachrichten", () => {
    expect(anredeFromOwnMessages(["Hi Max, schick mir bitte deinen Ausweis.", "Passt dir morgen?"])).toBe("Du");
    expect(anredeFromOwnMessages(["Bitte laden Sie Ihren Ausweis hoch.", "Ich melde mich bei Ihnen."])).toBe("Sie");
    expect(anredeFromOwnMessages(["Alles klar, danke!"])).toBeNull();
  });
  it("nimmt nur echte eigene Nachrichten als Stilvorlage", () => {
    const samples = pickStyleSamples(["ok", "✅ Verifizierung bestätigt!", "Hi Max, schick mir bitte deinen Ausweis.", "hi max, schick mir bitte deinen  ausweis.", "Top, dann bis morgen um 10!"]);
    expect(samples).toEqual(["Hi Max, schick mir bitte deinen Ausweis.", "Top, dann bis morgen um 10!"]);
    expect(buildOwnStyleBlock(samples, "chat")).toContain("1. Hi Max, schick mir bitte deinen Ausweis.");
  });
  it("zeigt deine Korrekturen als Vorher/Nachher", () => {
    const block = buildCorrectionBlock([{ suggestion: "Guten Tag Herr Muster", finalText: "Hi Max" }, { suggestion: "", finalText: "x" }]);
    expect(block).toBe("Vorschlag war: Guten Tag Herr Muster\nSo hast du es gesendet: Hi Max");
  });
});

describe("KI-Gedächtnis: neue Ereignisse", () => {
  it("mischt Chat und E-Mail zeitlich und lässt automatische Texte weg", () => {
    const text = formatMemoryEvents([
      { at: "2026-12-02T10:00:00Z", channel: "mail", fromContact: false, text: "Vertrag ist raus." },
      { at: "2026-12-01T09:00:00Z", channel: "chat", fromContact: true, text: "Ich kann ab Januar." },
      { at: "2026-12-01T09:05:00Z", channel: "chat", fromContact: false, text: "✅ Verifizierung bestätigt!" },
    ]);
    expect(text).toBe("2026-12-01 09:00 Chat PERSON: Ich kann ab Januar.\n2026-12-02 10:00 E-Mail WIR: Vertrag ist raus.");
  });
  it("behält bei Überlänge die neuesten Ereignisse", () => {
    const text = formatMemoryEvents([
      { at: "2026-12-01T09:00:00Z", channel: "chat", fromContact: true, text: "alt ".repeat(60) },
      { at: "2026-12-02T09:00:00Z", channel: "chat", fromContact: true, text: "neu" },
    ], 60);
    expect(text).toBe("2026-12-02 09:00 Chat PERSON: neu");
  });
});

describe("KI-Antworten: Stand und Firmen-Wissen im Prompt", () => {
  it("zeigt erledigte Schritte und den einen nächsten Schritt", () => {
    const position = onboardingPosition({ hasAccount: true, profileStatus: "registriert", lastSeenAt: "2026-12-01", contractSigned: true, kycStatus: null, hasAssignment: false });
    const block = buildStatusBlock({ name: "Anna Beispiel", companyName: "Muster GmbH", role: "bewerber", position });
    expect(block).toContain("- [x] Arbeitsvertrag unterschrieben");
    expect(block).toContain("- [ ] Ausweis hochgeladen");
    expect(block).toContain("Nächster Schritt: Vertrag ist unterschrieben. Jetzt im Portal den Ausweis");
  });
  it("macht ohne bekannten Stand keine Aussagen zum Onboarding", () => {
    expect(buildStatusBlock({ name: "", companyName: "", role: "unbekannt", position: null })).toContain("keine Aussagen zu Vertrag, Ausweis oder Freischaltung");
  });
  it("liest Firmen-FAQ in verschiedenen Formen und überspringt inaktive", () => {
    expect(normalizeFaqEntries([{ question: "Wann ist Start?", answer: "Sofort." }, { frage: "Lohn?", antwort: "Zum 15." }, { question: "Alt", answer: "x", is_active: false }])).toEqual([
      { question: "Wann ist Start?", answer: "Sofort." }, { question: "Lohn?", answer: "Zum 15." },
    ]);
    expect(normalizeFaqEntries(null)).toEqual([]);
    expect(normalizeFaqEntries("Lohn kommt zum 15.")).toEqual([{ question: "Hinweise der Firma", answer: "Lohn kommt zum 15." }]);
  });
  it("Firmen-Antwort gewinnt gegen die allgemeine zur selben Frage", () => {
    const block = buildFaqBlock([[{ question: "Wann kommt der Lohn?", answer: "Zum 15." }], [{ question: "wann kommt der  Lohn?", answer: "Zum Monatsende." }]]);
    expect(block).toContain("Zum 15.");
    expect(block).not.toContain("Zum Monatsende.");
  });
});

describe("KI-Modell: ein Anbieter, ein Modell", () => {
  it("nutzt ohne Vorgabe das Standardmodell", () => {
    expect(resolveAiModel({})).toBe(AI_MODEL);
  });
  it("übernimmt die Vorgabe aus AI_MODEL", () => {
    expect(resolveAiModel({ AI_MODEL: " gpt-x " })).toBe("gpt-x");
  });
});
