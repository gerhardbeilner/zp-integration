// Theme-Registry: HTML/CSS/JS als raw Strings, damit sie im Server-Function-Bundle
// (Cloudflare Workers) verfügbar sind — kein FS-Zugriff zur Laufzeit.

import portalAccessJs from "../landing-themes/_shared/portal-access.js?raw";
import portalAccessCss from "../landing-themes/_shared/portal-access.css?raw";

import sharedFormHtml from "../landing-themes/_shared/form-section.html?raw";
import sharedFormCss from "../landing-themes/_shared/form-section.css?raw";
import sharedFormJs from "../landing-themes/_shared/form-section.js?raw";

export const SLOT_TYPES = ["text", "longtext", "textarea", "image", "color", "link"] as const;
export type SlotType = (typeof SLOT_TYPES)[number];

export type ThemeSlot = {
  key: string;
  label: string;
  type: SlotType;
  default: string;
  /** Optionale Gruppierung/Hinweis für den Editor (nur Anzeige). */
  group?: string;
  help?: string;
};

export type SitePageDef = {
  id: string;
  slug: string;
  title: string;
  enabled?: boolean;
  seo_title?: string;
  seo_description?: string;
};

export type ThemeFiles = {
  id: string;
  name: string;
  description: string;
  html: string;
  css: string;
  js: string;
  slots: ThemeSlot[];
  /** "site" = mehrseitige Komplett-Website, "single" (Default) = Einseiten-Landing */
  kind?: "single" | "site";
  /** Nur bei kind "site": Standard-Unterseiten des Themes */
  pages?: SitePageDef[];
  /** Nur bei kind "site": empfohlene Theme-Farben (werden bei Auswahl vorbelegt) */
  colors?: { primary?: string; secondary?: string };
};

function pickSlots(meta: any): ThemeSlot[] {
  if (meta?.slots && typeof meta.slots === 'object' && !Array.isArray(meta.slots)) {
    // Legacy-Format { key: default } — Typ wird aus dem Namen abgeleitet.
    return Object.entries(meta.slots).map(([key, value]) => ({
      key,
      label: key.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
      type: key.includes('image') ? 'image' : key.includes('text') || key.includes('sub') || key.includes('d') ? 'longtext' : 'text',
      default: String(value)
    }));
  }
  if (!Array.isArray(meta?.slots)) return [];
  // Array-Format: Typen kommen explizit aus meta.json; unbekannte Typen → text.
  return (meta.slots as any[])
    .filter((s) => s && typeof s.key === "string" && /^[a-z0-9_]+$/.test(s.key))
    .map((s) => ({
      ...s,
      key: s.key,
      label: String(s.label ?? s.key),
      type: (SLOT_TYPES as readonly string[]).includes(s.type) ? s.type : "text",
      default: String(s.default ?? ""),
    }));
}

/**
 * Entfernt nicht aufgelöste {{platzhalter}} aus fertig gerendertem HTML, damit
 * sie nie sichtbar auf veröffentlichten Seiten landen. Live-Mirror in
 * landing-server/server.js (stripUnresolvedPlaceholders).
 */
export function stripUnresolvedPlaceholders(html: string): string {
  return html.replace(/\{\{\s*[a-z0-9_]+\s*\}\}/gi, "");
}

// ===== Firmenwebseiten (site-N) =====
// Werden automatisch registriert: Ordner src/landing-themes/site-N/ mit
// meta.json + template.html + style.css (+ optional script.js, assets/).
const EXT_META = import.meta.glob("../landing-themes/site-*/meta.json", { eager: true, import: "default" }) as Record<string, any>;
const EXT_HTML = import.meta.glob("../landing-themes/site-*/template.html", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const EXT_CSS = import.meta.glob("../landing-themes/site-*/style.css", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const EXT_JS = import.meta.glob("../landing-themes/site-*/script.js", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;

function externalSiteThemes(): ThemeFiles[] {
  const out: ThemeFiles[] = [];
  for (const [path, meta] of Object.entries(EXT_META)) {
    const m = /site-(\d+)\/meta\.json$/.exec(path);
    if (!m) continue;
    const dir = path.replace(/meta\.json$/, "");
    const html = EXT_HTML[`${dir}template.html`];
    if (!html || !meta?.id) continue;
    const kind = meta.kind === "single" ? "single" : "site";
    out.push({
      id: String(meta.id),
      name: String(meta.name ?? meta.id),
      description: String(meta.description ?? ""),
      kind,
      pages: kind === "site" ? meta.pages : undefined,
      colors: meta.colors,
      html,
      css: EXT_CSS[`${dir}style.css`] ?? "",
      js: EXT_JS[`${dir}script.js`] ?? "",
      slots: pickSlots(meta),
    });
  }
  return out.sort((a, b) => Number(a.id.replace(/\D/g, "")) - Number(b.id.replace(/\D/g, "")));
}
const EXTERNAL_SITE_THEMES = externalSiteThemes();

// Jedes Theme bekommt eine eigene Bewerbungs-Sektion (inline, direkt auf der
// Landing Page). CTAs zeigen auf #bewerbung-form. Das /bewerbung im Portal
// ist ausschließlich für das geführte Bewerbungsgespräch (Chat/Tel) gedacht
// und nicht für Stammdaten-Eingabe.
function pickFormAssets(_id: string): { html: string; css: string } {
  return { html: sharedFormHtml, css: sharedFormCss };
}


// Themes mit bereits eingebauter Bewerbungs-Sektion (z.B. Privacy Guardian)
const HAS_OWN_FORM = new Set<string>([]);

// Modal-Wrapper: Formular ist standardmäßig versteckt und öffnet sich erst,
// wenn der Nutzer auf einen "Jetzt bewerben"-CTA (href="#bewerbung-form") klickt.
// Dadurch bleibt die Landing kompakt/seriös statt einem überlangen One-Pager.
const MODAL_CSS = `
/* ===== Bewerbungs-Modal ===== */
#lov-apply-modal{position:fixed;inset:0;z-index:9999;display:none;align-items:flex-start;justify-content:center;padding:40px 16px;overflow-y:auto;background:rgba(8,12,24,.62);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
#lov-apply-modal.is-open{display:flex}
#lov-apply-modal .lov-apply-dialog{position:relative;width:100%;max-width:880px;background:#fff;border-radius:18px;box-shadow:0 30px 80px rgba(0,0,0,.35);overflow:hidden;animation:lovApplyIn .25s ease}
@keyframes lovApplyIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
#lov-apply-modal .lov-apply-close{position:absolute;top:14px;right:14px;z-index:2;width:38px;height:38px;border-radius:50%;border:0;background:rgba(15,23,42,.85);color:#fff;font-size:22px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .2s}
#lov-apply-modal .lov-apply-close:hover{background:#0f172a}
#lov-apply-modal .lov-apply-body{max-height:calc(100vh - 80px);overflow-y:auto}
#lov-apply-modal .lov-apply-body > section{padding-top:32px;padding-bottom:32px}
body.lov-apply-open{overflow:hidden}
.lov-apply-duration{display:block;max-width:100%;margin:12px 0 0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;color:inherit;font-family:inherit;font-size:14px;font-weight:400;line-height:1.5;letter-spacing:0;text-transform:none;text-align:inherit;opacity:.8}
`;
const MODAL_JS = `
(function(){
  if (window.__lovApplyModalReady) return; window.__lovApplyModalReady = true;
  function addDurationHint(){
    if (document.querySelector('.lov-apply-duration')) return;
    var links = Array.prototype.slice.call(document.querySelectorAll('a[href*="#bewerbung-form"]'));
    var cta = links.find(function(link){ return !link.closest('nav, header'); });
    if (!cta) return;
    var hint = document.createElement('span');
    hint.className = 'lov-apply-duration';
    hint.textContent = 'Bewerbung dauert ca. 2 Minuten';
    hint.setAttribute('aria-label', 'Bewerbung dauert ca. 2 Minuten');
    // Keep helper text out of the button row (flex/grid layouts in every theme).
    var parent = cta.parentElement;
    var isActionRow = parent && Array.prototype.every.call(parent.children, function(child){
      return child.matches('a, button');
    });
    var anchor = isActionRow ? parent : cta;
    anchor.insertAdjacentElement('afterend', hint);
  }
  function open(){ var m=document.getElementById('lov-apply-modal'); if(!m) return; m.classList.add('is-open'); document.body.classList.add('lov-apply-open'); }
  function close(){ var m=document.getElementById('lov-apply-modal'); if(!m) return; m.classList.remove('is-open'); document.body.classList.remove('lov-apply-open'); if(location.hash==='#bewerbung-form'){ history.replaceState(null,'',location.pathname+location.search); } }
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a[href*="#bewerbung-form"]') : null;
    if (a){ e.preventDefault(); e.stopImmediatePropagation(); open(); return; }
    if (e.target && (e.target.id==='lov-apply-modal' || (e.target.classList && e.target.classList.contains('lov-apply-close')))){ e.preventDefault(); close(); }
  }, true);
  document.addEventListener('keydown', function(e){ if(e.key==='Escape') close(); });
  if (location.hash === '#bewerbung-form') open();
  window.addEventListener('hashchange', function(){ if(location.hash==='#bewerbung-form') open(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addDurationHint);
  else addDurationHint();
})();
`;

function withSharedForm(t: ThemeFiles): ThemeFiles {
  if (HAS_OWN_FORM.has(t.id)) return t;
  const { html: formHtml, css: formCss } = pickFormAssets(t.id);
  const modalHtml = `\n<div id="lov-apply-modal" role="dialog" aria-modal="true" aria-label="Bewerbungsformular">\n  <div class="lov-apply-dialog">\n    <button type="button" class="lov-apply-close" aria-label="Schließen">×</button>\n    <div class="lov-apply-body">${formHtml}</div>\n  </div>\n</div>\n`;
  // Manche Themes haben kein <script src="script.js"> im Template — ohne das
  // läuft weder das Bewerbungs-Modal noch das Mobile-Menü. Immer sicherstellen.
  const scriptTag = t.html.includes('script.js') ? "" : `\n<script src="script.js"></script>\n`;
  const tail = `${modalHtml}${scriptTag}`;
  const injectedHtml = t.html.includes("</body>")
    ? t.html.replace("</body>", `${tail}\n</body>`)
    : t.html + tail;
  // Sicherung: fehlt die Einbindung der Theme-Stildatei im Template, wird die
  // Seite komplett unformatiert ausgeliefert. Notfalls automatisch ergänzen.
  const withStylesheet = /<link[^>]+href=["']style\.css["']/i.test(injectedHtml)
    ? injectedHtml
    : injectedHtml.includes("</head>")
      ? injectedHtml.replace("</head>", `<link rel="stylesheet" href="style.css" />\n</head>`)
      : `<link rel="stylesheet" href="style.css" />\n${injectedHtml}`;
  const injectedCss = `${t.css}\n\n/* ===== Inline Bewerbungs-Sektion ===== */\n${formCss}\n${MODAL_CSS}\n${portalAccessCss}`;
  const baseJs = t.js.includes("application-form") ? t.js : `${t.js}\n\n${sharedFormJs}`;
  const injectedJs = `${portalAccessJs}\n${baseJs}\n${MODAL_JS}`;
  return { ...t, html: withStylesheet, css: injectedCss, js: injectedJs };
}


export const THEMES: ThemeFiles[] = EXTERNAL_SITE_THEMES.map(withSharedForm);

export function getTheme(id: string): ThemeFiles | undefined {
  return THEMES.find((t) => t.id === id);
}

/**
 * Zuordnung Theme → Landing-Welt.
 *  "fast"   = Auftraggeber/Partnerfirma-Optik (Vorbild procepta.digital)
 *  "broker" = Vermittlungsagentur-Optik (Vorbild top-personal.net)
 *  "both"   = passt in beiden Modi
 */
export type ThemeFlow = "fast" | "broker" | "both";

const THEME_FLOW: Record<string, ThemeFlow> = {};

export function themeFlow(id: string): ThemeFlow {
  return THEME_FLOW[id] ?? "both";
}

/** Optionale Anzeigenamen je Vorlage; ohne Eintrag gilt der Name aus meta.json. */
const THEME_DISPLAY: Record<string, { name: string; description: string }> = {};

const HIDDEN_THEMES = new Set<string>([]);

export function themeDisplayName(id: string, fallback: string): string {
  return THEME_DISPLAY[id]?.name ?? fallback;
}

export const THEME_LIST = THEMES.filter((t) => !HIDDEN_THEMES.has(t.id)).map((t) => ({
  id: t.id,
  name: THEME_DISPLAY[t.id]?.name ?? t.name,
  description: THEME_DISPLAY[t.id]?.description ?? t.description,
  slots: t.slots,
  flow: themeFlow(t.id),
}));

// Alle registrierten Firmenwebseiten sind bei „Neue Landing" auswählbar.
export const ACTIVE_THEME_IDS = new Set<string>(EXTERNAL_SITE_THEMES.map((t) => t.id));

/** Theme-IDs mit mehrseitigen Komplett-Websites. */
export function isSiteTheme(id: string): boolean {
  return getTheme(id)?.kind === "site";
}

/** Standard-Unterseiten eines Website-Themes (für neue Landings). */
export function defaultSitePages(id: string): SitePageDef[] {
  const theme = getTheme(id);
  if (theme?.kind !== "site" || !theme.pages) return [];
  return theme.pages.map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    enabled: p.enabled !== false,
    seo_title: "",
    seo_description: "",
  }));
}

function toThemeEntry(t: ThemeFiles) {
  return {
    id: t.id,
    name: THEME_DISPLAY[t.id]?.name ?? t.name,
    description: THEME_DISPLAY[t.id]?.description ?? t.description,
    slots: t.slots,
    flow: themeFlow(t.id),
  };
}

export const ACTIVE_THEME_LIST = THEMES.filter((t) => ACTIVE_THEME_IDS.has(t.id)).map(toThemeEntry);
export const ARCHIVE_THEME_LIST = THEMES.filter((t) => !ACTIVE_THEME_IDS.has(t.id)).map(toThemeEntry);

export function isActiveTheme(id: string): boolean {
  return ACTIVE_THEME_IDS.has(id);
}
