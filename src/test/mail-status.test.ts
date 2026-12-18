import { describe, it, expect } from "vitest";
import { mailStatus } from "@/lib/mail-status";
import { matchMailsToPeople, mailAddressVariants } from "@/lib/lead-mailing";
describe("mailStatus", () => {
  it("bounced wins", () => expect(mailStatus({ bounced_at: "x", opened_at: "y" })).toBe("bounced"));
  it("opened over delivered", () => expect(mailStatus({ delivered_at: "x", opened_at: "y" })).toBe("opened"));
  it("delivered = unread", () => expect(mailStatus({ delivered_at: "x" })).toBe("delivered"));
  it("nothing = sent", () => expect(mailStatus({})).toBe("sent"));
});
describe("matchMailsToPeople", () => {
  it("matches profile email without application_id and ignores case / googlemail", () => {
    const { latest } = matchMailsToPeople(
      [{ id: "m1", created_at: "2026-12-01T10:00:00Z", peer_email: "TzuchiOng89@googlemail.com", delivered_at: null }],
      [{ id: "prof-1", ids: ["prof-1"], emails: mailAddressVariants("tzuchiong89@gmail.com") }],
    );
    expect(latest["prof-1"]?.id).toBe("m1");
    expect(mailStatus(latest["prof-1"]!)).toBe("sent");
  });
});
