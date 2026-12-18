// @vitest-environment node
import { expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { getTheme, stripUnresolvedPlaceholders } from "@/lib/landing-themes";
import { renderSitePage } from "@/lib/landing-site";

it("Die IT Jobs bleibt eine eigene Website mit eigenem Bewerbungsformular und Original-Impressum", () => {
  const theme = getTheme("site-27")!;
  expect(theme.css).toContain("--font-sans:");
  const slots = Object.fromEntries(theme.slots.map((s) => [s.key, s.default]));
  Object.assign(slots, { primary_color: "#282a2f", secondary_color: "#efeeeb" });
  for (const p of theme.pages ?? []) {
    const result = renderSitePage(theme, { pages: theme.pages, slug: p.slug, slots });
    expect(result.status).toBe(200);
    if (p.id === "impressum") expect(result.html).toContain("HRB 173990");
    if (p.id === "bewerbung") {
      // Formular steht direkt auf der Seite, ohne Zwischenklick ins Standard-Fenster.
      const page = result.html.split("<main>")[1]?.split("</main>")[0] ?? "";
      expect(page).toContain("data-lv-apply-send");
      expect(page).not.toContain('href="#bewerbung-form"');
      expect(page).toMatch(/<input[^>]*name="phone"[^>]*required/);
    }
    const out = process.env["THEME_CHECK_OUTPUT"];
    if (out) {
      mkdirSync(out, { recursive: true });
      const css = theme.css.replace(/\{\{primary_color\}\}/g, slots.primary_color!).replace(/\{\{secondary_color\}\}/g, slots.secondary_color!);
      const html = stripUnresolvedPlaceholders(result.html).replace(/<link[^>]*href="style.css"[^>]*>/g, `<style>${css}</style>`).replace(/<script src="script.js"><\/script>/g, `<script>${theme.js}</script>`);
      writeFileSync(`${out}/${p.id}.html`, html);
    }
  }
  const hidden = renderSitePage(theme, { pages: theme.pages?.map((p) => p.id === "karriere" ? { ...p, enabled: false } : p), slug: "", slots });
  const nav = hidden.html.match(/<nav[^>]*aria-label="Hauptnavigation"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  expect(nav).not.toContain('href="/karriere"');
});