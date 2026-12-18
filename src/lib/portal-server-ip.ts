// Öffentliche IP des Portal-Servers (Frontend), Ziel der portal.<firmen-domain>-Einträge.
// Kommt pro Instanz aus PORTAL_SERVER_IP (Server) bzw. VITE_PORTAL_SERVER_IP (Browser),
// die scripts/setup-all-in-one.sh schreibt. Ohne Angabe gilt die bisherige Instanz.
export const LEGACY_PORTAL_SERVER_IP = "190.97.167.124";

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isIpv4(value: string): boolean {
  const m = IPV4.exec(value.trim());
  return !!m && m.slice(1).every((part) => Number(part) <= 255);
}

export function pickPortalServerIp(...candidates: Array<string | undefined>): string {
  for (const c of candidates) {
    if (c && isIpv4(c)) return c.trim();
  }
  return LEGACY_PORTAL_SERVER_IP;
}

export function portalServerIp(): string {
  const serverValue = typeof process !== "undefined" ? process.env?.["PORTAL_SERVER_IP"] : undefined;
  return pickPortalServerIp(serverValue, import.meta.env["VITE_PORTAL_SERVER_IP"] as string | undefined);
}
