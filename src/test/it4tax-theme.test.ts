// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { getTheme } from '@/lib/landing-themes';
import { renderSitePage } from '@/lib/landing-site';

const script = readFileSync('src/landing-themes/site-26/script.js', 'utf8');
const theme = getTheme('site-26')!;
function open(slug: string) {
  const slots = Object.fromEntries(theme.slots.map(s => [s.key, s.default]));
  document.documentElement.innerHTML = renderSitePage(theme, { pages: theme.pages, slug, slots }).html;
  Object.assign(window, { PORTAL_API: 'https://portal.example.test/api/public/applications', TENANT_ID: 'test-company' });
  window.eval(readFileSync('src/landing-themes/_shared/portal-access.js', 'utf8'));
  window.eval(script);
}
function fill(name: string, value: string) {
  (document.querySelector(`[name="${name}"]`) as HTMLInputElement).value = value;
}
function consent() { (document.querySelector('[name="consent"]') as HTMLInputElement).checked = true; }
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; window.history.replaceState({}, '', '/'); });
describe('it 4 tax Website-Anbindung', () => {
  it('übernimmt die Stelle aus dem Bewerbungslink', () => {
    window.history.replaceState({}, '', '/bewerbung?stelle=kundensupport'); open('bewerbung');
    expect((document.querySelector('[name="position"]') as HTMLSelectElement).value).toBe('kundensupport');
  });
  it('sendet ohne Datenschutz-Zustimmung keine Bewerbung', () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch); open('bewerbung');
    fill('name', 'Test Person'); fill('email', 'test@example.test');
    (document.querySelector('[data-lv-apply-send]') as HTMLButtonElement).click();
    expect(fetch).not.toHaveBeenCalled();
    expect(document.querySelector('[role="status"]')?.textContent).toContain('Datenverarbeitung');
  });
  it('übermittelt eine kurze Bewerbung mit fester Stelle und zeigt den Portalzugang ohne Passwort-URL', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, portal_access: { email: 'test@example.test', password: '<test-secret>', login_url: 'https://portal.example.test/login' } }) });
    const fbq = vi.fn();
    vi.stubGlobal('fetch', fetch); vi.stubGlobal('fbq', fbq); open('karriere/app-tester');
    fill('name', 'Test Person'); fill('email', 'test@example.test'); fill('phone', '+49000000000'); consent();
    (document.querySelector('[data-lv-apply-send]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Dein Portalzugang ist bereit'));
    expect(fbq).toHaveBeenCalledWith('track', 'Lead');
    const payload = JSON.parse(fetch.mock.calls[0]![1].body);
    expect(payload).toMatchObject({ full_name: 'Test Person', email: 'test@example.test', phone: '+49000000000', tenant_id: 'test-company', dsgvo_consent: true, message: 'Stelle: App Tester (m/w/d)' });
    expect(document.querySelector('[type="file"]')).toBeNull();
    expect(document.querySelector('[data-lv-apply-thanks]')?.textContent).toContain('<test-secret>');
    expect(document.querySelector('[data-lv-apply-thanks] script')).toBeNull();
    expect(document.querySelector('[data-lv-apply-thanks] a')?.getAttribute('href')).toBe('https://portal.example.test/login');
  });
  it('sendet ohne Handynummer keine Bewerbung', () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch); open('bewerbung');
    fill('name', 'Test Person'); fill('email', 'test@example.test'); consent();
    (document.querySelector('[data-lv-apply-send]') as HTMLButtonElement).click();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('erklärt den nächsten Schritt, wenn keine neuen Zugangsdaten erstellt wurden', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, portal_access: null }) });
    vi.stubGlobal('fetch', fetch); open('bewerbung');
    fill('name', 'Test Person'); fill('email', 'test@example.test'); fill('phone', '+49000000000'); fill('position', 'app-tester'); consent();
    (document.querySelector('[data-lv-apply-send]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(document.querySelector('[data-lv-apply-thanks]')?.textContent).toContain('bisherigen Zugangsdaten'));
    expect(document.body.textContent).not.toContain('Dein Portalzugang ist bereit');
  });
  it('sendet die Kontaktanfrage an das Portal statt an fremde Dienste', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    const fbq = vi.fn();
    vi.stubGlobal('fetch', fetch); vi.stubGlobal('fbq', fbq); open('kontakt');
    fill('name', 'Test Person'); fill('email', 'test@example.test'); fill('message', 'Testnachricht'); consent();
    (document.querySelector('[data-lv-contact-send]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(document.querySelector('[role="status"]')?.textContent).toContain('angekommen'));
    expect(fbq).not.toHaveBeenCalled();
    expect(fetch.mock.calls[0]![0]).toBe('https://portal.example.test/api/public/contact');
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toMatchObject({ name: 'Test Person', email: 'test@example.test', message: 'Testnachricht', tenant_id: 'test-company' });
  });
  it('erlaubt nach einem Versandfehler einen erneuten Versuch', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error('network')); vi.stubGlobal('fetch', fetch); open('bewerbung');
    fill('name', 'Test Person'); fill('email', 'test@example.test'); fill('phone', '+49000000000'); fill('position', 'app-tester'); consent();
    const button = document.querySelector('[data-lv-apply-send]') as HTMLButtonElement; button.click();
    await vi.waitFor(() => expect(document.querySelector('[role="status"]')?.textContent).toContain('fehlgeschlagen'));
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect((document.querySelector('[name="email"]') as HTMLInputElement).value).toBe('test@example.test');
  });
});