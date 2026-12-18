import { describe, it, expect, vi, afterEach } from "vitest";
import { dedupeMailTargets, sendPortalMailIndividually } from "@/lib/lead-mailing.server";

function fakeDb() {
  const inserts: any[] = [];
  const chain: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown) => ok({ data: null, error: null });
      if (prop === "insert") return (row: unknown) => { inserts.push(row); return chain; };
      return () => chain;
    },
  });
  return { db: { from: () => chain }, inserts };
}

function stubResend(failFor: string[] = []) {
  const bodies: any[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    const fail = failFor.includes(body.to[0]);
    return { ok: !fail, status: fail ? 422 : 200, text: async () => (fail ? "ungültig" : JSON.stringify({ id: `id-${bodies.length}` })) };
  }));
  return bodies;
}

const base = { tenantId: "t1", senderEmail: "info@muster.de", senderName: "Muster GmbH", apiKey: "k", pauseMs: 0 };
const three = [
  { email: "anna@example.com", name: "Anna Alt", applicationId: "a1" },
  { email: "bert@example.com", name: "Bert Berg", profileId: "p1" },
  { email: "frei@example.com" },
];

afterEach(() => vi.unstubAllGlobals());

describe("Postfach: Versand an mehrere Empfänger", () => {
  it("schickt jedem Empfänger eine eigene Mail, in der nur seine Adresse steht", async () => {
    const bodies = stubResend();
    const { db } = fakeDb();
    const res = await sendPortalMailIndividually(db, { ...base, recipients: three, subject: "Info", text: "Hallo zusammen" });
    expect(res.sent).toEqual(three.map((r) => r.email));
    expect(bodies).toHaveLength(3);
    bodies.forEach((body, i) => {
      expect(body.to).toEqual([three[i]!.email]);
      expect(body).not.toHaveProperty("bcc");
      expect(body).not.toHaveProperty("cc");
      const raw = JSON.stringify(body);
      for (const other of three.filter((_, j) => j !== i)) expect(raw).not.toContain(other.email);
    });
  });

  it("legt für jeden Empfänger einen eigenen Verlaufseintrag an", async () => {
    stubResend();
    const { db, inserts } = fakeDb();
    await sendPortalMailIndividually(db, { ...base, recipients: three, subject: "Info", text: "Hallo" });
    expect(inserts.map((r) => [r.to_email, r.peer_email])).toEqual(three.map((r) => [r.email, r.email]));
    expect(inserts.map((r) => r.application_id)).toEqual(["a1", null, null]);
    expect(inserts.map((r) => r.profile_id)).toEqual([null, "p1", null]);
    expect(inserts.every((r) => r.direction === "out" && r.tenant_id === "t1")).toBe(true);
  });

  it("sendet an die übrigen weiter, wenn eine Adresse scheitert, und speichert dafür keinen Verlauf", async () => {
    stubResend(["bert@example.com"]);
    const { db, inserts } = fakeDb();
    const res = await sendPortalMailIndividually(db, { ...base, recipients: three, subject: "Info", text: "Hallo" });
    expect(res.sent).toEqual(["anna@example.com", "frei@example.com"]);
    expect(res.failed.map((f) => f.email)).toEqual(["bert@example.com"]);
    expect(inserts.map((r) => r.to_email)).toEqual(["anna@example.com", "frei@example.com"]);
  });

  it("setzt den Namen je Empfänger ein, nie den eines anderen", async () => {
    const bodies = stubResend();
    const { db, inserts } = fakeDb();
    await sendPortalMailIndividually(db, { ...base, recipients: three, subject: "Für {Vorname}", text: "Guten Tag {Vorname} {Nachname},\nviele Grüße", personalize: true });
    expect(bodies.map((b) => b.subject)).toEqual(["Für Anna", "Für Bert", "Für"]);
    expect(inserts[0].body_text).toContain("Guten Tag Anna Alt,");
    expect(inserts[1].body_text).toContain("Guten Tag Bert Berg,");
    expect(inserts[2].body_text).toContain("Guten Tag,");
    expect(bodies[1].text).not.toContain("Anna");
  });

  it("schreibt dieselbe Adresse nur einmal an", () => {
    expect(dedupeMailTargets([{ email: "A@Example.com", profileId: "p1" }, { email: "a@example.com" }, { email: " b@example.com " }]))
      .toEqual([{ email: "a@example.com", profileId: "p1" }, { email: "b@example.com" }]);
  });
});
