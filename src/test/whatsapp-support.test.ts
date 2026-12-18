import { describe,it,expect } from 'vitest';
import { buildSupportHref } from '@/lib/whatsapp-support';
describe('Firmen-Support',()=>{
 it('öffnet die Firmennummer mit dem gewählten Begrüßungstext',()=>{expect(buildSupportHref('+49 151 12345678','Hallo Firma')).toBe('https://wa.me/4915112345678?text=Hallo%20Firma');});
 it('akzeptiert ausschließlich WhatsApp-Links und gültige Nummern',()=>{expect(buildSupportHref('https://example.test')).toBeNull();expect(buildSupportHref('12')).toBeNull();expect(buildSupportHref('https://wa.me/4915112345678')).toBe('https://wa.me/4915112345678');});
});
