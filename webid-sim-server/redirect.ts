/** The legacy apex must never serve an identification form. */
export function webidApexRedirect(host: string): string | null {
  const normalized=host.toLowerCase().split(':')[0];
  return normalized==='webid-portal.com'||normalized==='www.webid-portal.com'?'https://webid-gateway.com/':null;
}
