import { describe, expect, it } from "vitest";
import { LEGACY_PORTAL_SERVER_IP, pickPortalServerIp } from "@/lib/portal-server-ip";

describe("Portal-Server-IP je Instanz", () => {
  it("nimmt die eingestellte IP des neuen Frontend-Servers", () => {
    expect(pickPortalServerIp("190.97.165.55")).toBe("190.97.165.55");
  });
  it("fällt ohne gültige Angabe auf die bisherige Instanz zurück", () => {
    expect(pickPortalServerIp(undefined, "")).toBe(LEGACY_PORTAL_SERVER_IP);
    expect(pickPortalServerIp("999.1.1.1", "kein-ip")).toBe(LEGACY_PORTAL_SERVER_IP);
  });
  it("bevorzugt den Server-Wert vor dem Browser-Wert", () => {
    expect(pickPortalServerIp("190.97.165.55", "190.97.167.124")).toBe("190.97.165.55");
  });
});
