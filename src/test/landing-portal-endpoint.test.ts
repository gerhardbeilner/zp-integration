// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

// Die Funktion, die den Bewerbungs-Endpoint in eine Landing-Seite einsetzt,
// wird direkt aus der Runtime des Landing-Servers (landing-server/server.js)
// extrahiert — so prüfen wir den Code, der live läuft, nicht eine Kopie.
const serverSrc = readFileSync(join(__dirname, "..", "..", "landing-server", "server.js"), "utf8");
const start = serverSrc.indexOf("function injectLandingConfig(");
const end = serverSrc.indexOf("// Entfernt doppelte Impressum-/Datenschutz-Links aus dem Theme-Footer.");
expect(start).toBeGreaterThan(0);
expect(end).toBeGreaterThan(start);
const code = serverSrc.slice(start, end);

const LIVE = "https://mb-portal.de/api/public/applications";
const DEAD = "https://portal.mb-portal.com/api/public/applications";

function render(envEndpoint: string, storedEndpoint: string): string {
  const sandbox: Record<string, unknown> = {
    PORTAL_API_ENDPOINT: envEndpoint,
    console: { error: () => {} },
    buildPixelBlock: () => "",
    buildApplyModeBlock: () => "",
  };
  vm.runInNewContext(
    code + "\nglobalThis.__out = { injectLandingConfig };",
    sandbox,
  );
  const { injectLandingConfig } = sandbox.__out as {
    injectLandingConfig: (html: string, row: Record<string, unknown>) => string;
  };
  return injectLandingConfig("<html><head></head><body></body></html>", {
    id: "11111111-1111-1111-1111-111111111111",
    tenant_id: "22222222-2222-2222-2222-222222222222",
    flow_type: "classic",
    slug: "test",
    branding: { api_endpoint: storedEndpoint },
  });
}

describe("Landing-Server: die .env entscheidet über den Bewerbungs-Endpoint", () => {
  it("ignoriert einen in der Landing gespeicherten Endpoint", () => {
    const html = render(LIVE, DEAD);
    expect(html).toContain(`window.PORTAL_API = "${LIVE}"`);
    expect(html).not.toContain(DEAD);
  });

  it("nutzt den gespeicherten Wert, wenn die .env leer ist", () => {
    const html = render("", DEAD);
    expect(html).toContain(`window.PORTAL_API = "${DEAD}"`);
  });

  it("sendet Bewerbungen an die live Adresse, egal was in der Landing steht", () => {
    const html = render(LIVE, "https://api.mb-portal.com/api/public/applications");
    expect(html).toContain(`window.PORTAL_API = "${LIVE}"`);
    expect(html).not.toContain("mb-portal.com");
  });
});
