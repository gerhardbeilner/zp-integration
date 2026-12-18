import { describe, it, expect } from "vitest";
import { hasPortalConnection } from "../lib/portal-connection";
describe("existing portal server configuration", () => {
  it("requires the existing server URL and public key before enabling access", () => {
    expect(hasPortalConnection("https://api.portalmitarbeiter.com", undefined)).toBe(false);
    expect(hasPortalConnection(undefined, "public-test-key")).toBe(false);
    expect(hasPortalConnection("https://api.portalmitarbeiter.com", "public-test-key")).toBe(true);
  });
  it("does not accept insecure or invalid server URLs", () => {
    expect(hasPortalConnection("http://api.portalmitarbeiter.com", "public-test-key")).toBe(false);
    expect(hasPortalConnection("invalid", "public-test-key")).toBe(false);
  });
});
