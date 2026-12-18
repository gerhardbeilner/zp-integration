// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { getTheme, stripUnresolvedPlaceholders } from '@/lib/landing-themes';
import { renderSitePage } from '@/lib/landing-site';

const script = readFileSync('src/landing-themes/_shared/portal-access.js', 'utf8');
const render = (access: unknown) => {
  window.eval(script);
  const host = document.createElement('div'); document.body.appendChild(host);
  const fn = (window as unknown as { lvRenderPortalAccess: (a: unknown, h: HTMLElement) => boolean }).lvRenderPortalAccess;
  return { host, ok: fn(access, host) };
};
afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });
it('kopiert das temporäre Passwort ohne Zugangsdaten in die Login-URL zu schreiben', async () => {
  const copy = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  const { host } = render({ email: 'test@example.test', password: '<temporary>', login_url: 'https://portal.example.test/login' });
  (host.querySelector('[aria-label="Temporäres Passwort kopieren"]') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(copy).toHaveBeenCalledWith('<temporary>'));
  expect(host.querySelector('[role="status"]')?.textContent).toBe('Temporäres Passwort kopiert.');
  const cta = host.querySelector('.lv-access-cta') as HTMLAnchorElement;
  expect(cta.href).toBe('https://portal.example.test/login');
  expect(new URL(cta.href).search).toBe('');
  expect(cta.href).not.toContain('temporary');
});
it('zeigt bei gesperrter Zwischenablage eine manuelle Alternative', async () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
  const { host } = render({ email: 'test@example.test', password: 'demo', login_url: 'https://portal.example.test/login' });
  (host.querySelector('[aria-label="E-Mail-Adresse kopieren"]') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(host.querySelector('[role="status"]')?.textContent).toContain('manuell'));
});
it('rendert Passwort als Text und erlaubt keine ausführbare Portal-URL', () => {
  const { host } = render({ email: 'test@example.test', password: '<img src=x onerror=alert(1)>', login_url: 'javascript:alert(1)' });
  expect(host.querySelector('img')).toBeNull();
  expect(host.querySelector('a')).toBeNull();
});
it('zeigt keinen bereiten Zugang ohne Konto-Zugangsdaten', () => {
  expect(render(null).ok).toBe(false);
});
it('liefert die gemeinsame Erfolgsansicht in beiden Website-Bundles', () => {
  for (const id of ['site-26', 'site-27']) {
    const theme = getTheme(id)!;
    expect(theme.js).toContain('window.lvRenderPortalAccess =');
    expect(theme.css).toContain('.lv-access .lv-access-cta');
    const output = process.env['ACCESS_CHECK_OUTPUT'];
    if (output) {
      mkdirSync(output, { recursive: true });
      const slots = { ...Object.fromEntries(theme.slots.map(s => [s.key, s.default])), primary_color: theme.colors?.primary ?? '#5b4fc9', secondary_color: theme.colors?.secondary ?? '#d9cff5' };
      const css = theme.css.replace(/\{\{primary_color\}\}/g, slots.primary_color).replace(/\{\{secondary_color\}\}/g, slots.secondary_color);
      const page = renderSitePage(theme, { pages: theme.pages, slug: 'bewerbung', slots });
      const html = stripUnresolvedPlaceholders(page.html)
        .replace(/<link[^>]*href="style.css"[^>]*>/g, `<style>${stripUnresolvedPlaceholders(css)}</style>`)
        .replace(/<script src="script.js"><\/script>/g, `<script>window.PORTAL_API='https://portal.example.test/api/public/applications';window.PORTAL_URL='https://portal.example.test';window.TENANT_ID='demo';</script><script>${theme.js}</script>`);
      writeFileSync(`${output}/${id}.html`, html);
    }
  }
});
