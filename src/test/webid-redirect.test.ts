import { describe,it,expect } from 'vitest';
import { webidApexRedirect } from '../../webid-sim-server/redirect';
describe('WebID-Hauptdomain',()=>{
 it('leitet die alte Hauptdomain direkt auf den Originalanbieter',()=>{expect(webidApexRedirect('webid-portal.com')).toBe('https://webid-gateway.com/');expect(webidApexRedirect('WWW.WEBID-PORTAL.COM:443')).toBe('https://webid-gateway.com/');});
 it('verändert registrierte Schulungsdomains nicht',()=>{expect(webidApexRedirect('it-agentur-webid-portal.com')).toBeNull();expect(webidApexRedirect('kunde.webid-portal.com')).toBeNull();});
});
