import { describe, it, expect } from "vitest";
import { buildTwilioBody, buildTwilioUrl, sendCompanySms } from "@/lib/sms.server";

describe("Twilio SMS", () => {
  it("sends the company name as sender in form encoding", () => {
    const p = new URLSearchParams(buildTwilioBody("+4915112345678", "MeineFirma", "Hallo"));
    expect(p.get("From")).toBe("MeineFirma");
    expect(p.get("To")).toBe("+4915112345678");
    expect(buildTwilioUrl("AC1")).toBe("https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json");
  });
  it("skips without credentials instead of failing", async () => {
    delete process.env["TWILIO_ACCOUNT_SID"];
    const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: q.row }), insert: async () => ({}) };
    const sb = { from: (t: string) => { q.row = t === "tenants" ? { name: "Firma", sms_enabled: true } : null; return q; } };
    const r = await sendCompanySms(sb, { tenantId: "t", phone: "015112345678", text: "x", kind: "test" });
    expect(r).toEqual({ status: "skipped", reason: "api_key_missing" });
  });
});
