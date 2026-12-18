import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { isOptOutMessage, phoneTail, replyHint } from "@/lib/sms-inbound";
import { computeTwilioSignature, verifyTwilioSignature } from "@/lib/sms-inbound.server";

describe("SMS inbound", () => {
  it("STOP-Wörter melden ab, normaler Text nicht", () => {
    expect(isOptOutMessage(" Stopp! ")).toBe(true);
    expect(isOptOutMessage("STOP")).toBe(true);
    expect(isOptOutMessage("Bitte nicht stoppen, ich habe eine Frage")).toBe(false);
  });
  it("ordnet unterschiedlich gespeicherte Nummern gleich zu", () => {
    expect(phoneTail("0151 12345678")).toBe(phoneTail("+4915112345678"));
    expect(phoneTail("004915112345678")).toBe(phoneTail("+4915112345678"));
  });
  it("Antwort-Hinweis nur mit Empfangsnummer", () => {
    expect(replyHint(null)).toBe("");
    expect(replyHint("+4915100000")).toContain("+4915100000");
  });
  it("prüft die Twilio-Signatur (URL + sortierte Parameter)", () => {
    const url = "https://mycompany.com/myapp.php?foo=1&bar=2";
    const params = { CallSid: "CA1234567890ABCDE", Caller: "+12349013030", Digits: "1234", From: "+12349013030", To: "+18005551212" };
    const manual = createHmac("sha1", "12345")
      .update(url + "CallSidCA1234567890ABCDECaller+12349013030Digits1234From+12349013030To+18005551212").digest("base64");
    expect(computeTwilioSignature("12345", url, params)).toBe(manual);
    expect(verifyTwilioSignature("12345", url, params, manual)).toBe(true);
    expect(verifyTwilioSignature("12345", url, params, "falsch")).toBe(false);
  });
});
