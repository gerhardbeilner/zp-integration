import { createFileRoute, Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import {
  CalendarDays, CheckCircle2, ClipboardList, FileSignature, IdCard, LayoutDashboard, Mail, MessageCircle, Search, Send,
  Settings, Smartphone, Sparkles, Users,
} from "lucide-react";
import { DESIGN_DIRECTIONS, getDesignDirection, type DesignDirection } from "@/lib/design-directions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/design-vorschau")({
  validateSearch: (search: Record<string, unknown>): { design?: string } =>
    typeof search["design"] === "string" ? { design: search["design"] } : {},
  head: () => ({
    meta: [
      { title: "Design-Vorschau – drei Richtungen für das Portal" },
      { name: "description", content: "Obsidian Glass, Clean Minimal und Fintech Dashboard im direkten Vergleich am Beispiel des Admin-Portals." },
      { property: "og:title", content: "Design-Vorschau – drei Richtungen für das Portal" },
      { property: "og:description", content: "Drei Gestaltungsrichtungen für Admin- und Mitarbeiter-Portal zum Vergleichen." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: [
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&family=Sora:wght@500;600;700&display=swap" },
    ],
  }),
  component: DesignPreviewPage,
});

const NAV = [
  { label: "Dashboard", icon: LayoutDashboard, active: true },
  { label: "Bewerbungen", icon: Users, badge: "12" },
  { label: "Mitarbeiter", icon: Users },
  { label: "Aufträge", icon: ClipboardList },
  { label: "Chat", icon: MessageCircle, badge: "3" },
  { label: "Postfach", icon: Mail },
  { label: "SMS-Nummern", icon: Smartphone },
  { label: "Termine", icon: CalendarDays },
];

const STATS = [
  { label: "Neue Bewerbungen", value: "48", hint: "+12 heute" },
  { label: "Ohne Vertrag", value: "17", hint: "Erinnerung möglich" },
  { label: "Ohne Ausweis", value: "9", hint: "3 seit gestern" },
  { label: "Bereit zur Freischaltung", value: "6", hint: "wartet auf dich" },
];

const PEOPLE = [
  { name: "Lena Hoffmann", firm: "Nordlicht Service GmbH", step: "Bereit zur Freischaltung", tone: "ok" as const, time: "vor 4 Min." },
  { name: "Jonas Becker", firm: "Nordlicht Service GmbH", step: "Ohne Ausweis", tone: "warn" as const, time: "vor 22 Min." },
  { name: "Aylin Kaya", firm: "Küstenwerk Digital", step: "Ohne Vertrag", tone: "warn" as const, time: "vor 1 Std." },
  { name: "Marco Lehmann", firm: "Küstenwerk Digital", step: "Aktiv im Auftrag", tone: "info" as const, time: "vor 2 Std." },
];

function DesignPreviewPage() {
  const { design } = Route.useSearch();
  const d = getDesignDirection(design);
  const frame = { ...d.tokens, background: d.canvas, fontFamily: d.fontSans, "--dv-heading": d.fontHeading } as CSSProperties;
  const surface = d.glass ? "bg-card backdrop-blur-xl border border-border shadow-2xl shadow-black/30" : "bg-card border border-border shadow-xs";
  const pad = d.dense ? "p-3" : "p-4 sm:p-5";
  const gap = d.dense ? "gap-3" : "gap-4";

  return (
    <div style={frame} className="min-h-screen text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 py-3 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h1 className="text-base font-semibold" style={{ fontFamily: d.fontHeading }}>Design-Vorschau für das Portal</h1>
            <p className="text-xs text-muted-foreground">Beispieldaten – nur zum Vergleichen der Optik</p>
          </div>
          <nav aria-label="Design wählen" className="grid grid-cols-3 gap-1.5">
            {DESIGN_DIRECTIONS.map((opt) => (
              <Link
                key={opt.id}
                to="/design-vorschau"
                search={{ design: opt.id }}
                aria-current={opt.id === d.id ? "page" : undefined}
                className={`rounded-md border px-2 py-2 text-center text-xs sm:text-sm font-medium transition-colors ${opt.id === d.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"}`}
              >
                {opt.name}
              </Link>
            ))}
          </nav>
          <p className="text-sm text-muted-foreground">{d.tagline}</p>
        </div>
      </header>

      <div className={`mx-auto max-w-7xl px-3 sm:px-6 py-4 sm:py-6 grid lg:grid-cols-[15rem_minmax(0,1fr)] ${gap}`}>
        <Sidebar d={d} surface={surface} />

        <main className={`min-w-0 grid ${gap}`}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <h2 className={`${d.dense ? "text-xl" : "text-2xl"} font-semibold tracking-tight truncate`} style={{ fontFamily: d.fontHeading }}>Guten Abend, Jenni</h2>
              <p className="text-sm text-muted-foreground">Dienstag, 15. Dezember</p>
            </div>
            <Button className="gap-2 shrink-0"><Send className="h-4 w-4" />Erinnerung senden</Button>
          </div>

          <section aria-label="Kennzahlen" className={`grid grid-cols-2 xl:grid-cols-4 ${gap}`}>
            {STATS.map((s) => (
              <div key={s.label} className={`rounded-xl ${surface} ${pad}`}>
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className={`${d.dense ? "text-2xl" : "text-3xl"} font-semibold mt-1 tabular-nums`} style={{ fontFamily: d.fontHeading }}>{s.value}</p>
                <p className="text-xs mt-1 text-accent-foreground">{s.hint}</p>
              </div>
            ))}
          </section>

          <div className={`grid xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] ${gap}`}>
            <section aria-label="Bewerbungen" className={`rounded-xl ${surface} min-w-0`}>
              <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border ${pad}`}>
                <h3 className="font-semibold truncate" style={{ fontFamily: d.fontHeading }}>Bewerbungen</h3>
                <p className="flex items-center gap-2 w-32 sm:w-52 h-9 rounded-md border border-input px-2.5 text-sm text-muted-foreground">
                  <Search className="h-4 w-4 shrink-0" />Suchen
                </p>
              </div>
              <ul className="divide-y divide-border">
                {PEOPLE.map((p) => (
                  <li key={p.name} className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 ${d.dense ? "px-3 py-2" : "px-4 sm:px-5 py-3"}`}>
                    <span className="h-9 w-9 shrink-0 rounded-full bg-accent text-accent-foreground grid place-items-center text-xs font-semibold">
                      {p.name.split(" ").map((w) => w[0]).join("")}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{p.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{p.firm} · {p.time}</p>
                    </div>
                    <Badge variant={p.tone === "ok" ? "default" : p.tone === "warn" ? "secondary" : "outline"} className="shrink-0">{p.step}</Badge>
                  </li>
                ))}
              </ul>
              <div className={`flex flex-wrap gap-2 border-t border-border ${pad}`}>
                <Button size="sm">Freischalten</Button>
                <Button size="sm" variant="secondary">Alle ohne Vertrag</Button>
                <Button size="sm" variant="outline">Alle ohne Ausweis</Button>
                <Button size="sm" variant="ghost">Mehr</Button>
              </div>
            </section>

            <section aria-label="Chat" className={`rounded-xl ${surface} min-w-0 grid grid-rows-[auto_minmax(0,1fr)_auto]`}>
              <div className={`border-b border-border ${pad}`}>
                <h3 className="font-semibold" style={{ fontFamily: d.fontHeading }}>Chat mit Jonas Becker</h3>
                <p className="text-xs text-muted-foreground">Ohne Ausweis · Nordlicht Service GmbH</p>
              </div>
              <div className={`space-y-2 ${pad}`}>
                <p className="max-w-[85%] rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm">Wo lade ich den Ausweis hoch? Finde das nicht.</p>
                <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary text-primary-foreground px-3 py-2 text-sm">Hi Jonas, links im Menü auf „Ausweis“, dann einfach mit dem Handy fotografieren.</p>
                <p className="max-w-[85%] rounded-2xl rounded-bl-sm bg-accent text-accent-foreground px-3 py-2 text-sm font-medium">🔐 Dein SMS-Code: 482913</p>
              </div>
              <div className={`border-t border-border space-y-2 ${pad}`}>
                <div className="rounded-lg border border-dashed border-border bg-accent/40 px-3 py-2 text-sm">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-accent-foreground"><Sparkles className="h-3.5 w-3.5" />KI-Vorschlag in deinem Stil</p>
                  <p className="mt-1">Top, danke dir! Ich schau gleich drüber und schalte dich dann frei.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" className="gap-1.5"><CheckCircle2 className="h-4 w-4" />Freigeben &amp; senden</Button>
                  <Button size="sm" variant="outline">Anpassen</Button>
                </div>
              </div>
            </section>
          </div>

          <section aria-label="Mitarbeiter-Ansicht" className={`rounded-xl ${surface} ${pad}`}>
            <h3 className="font-semibold" style={{ fontFamily: d.fontHeading }}>So sieht es der Bewerber: „Dein Start“</h3>
            <ol className={`mt-3 grid sm:grid-cols-3 ${gap}`}>
              {[
                { icon: FileSignature, title: "Vertrag unterschreiben", done: true, text: "Erledigt am 14.12." },
                { icon: IdCard, title: "Ausweis fotografieren", done: false, text: "Dauert etwa 2 Minuten" },
                { icon: CheckCircle2, title: "Freischaltung", done: false, text: "Danach startet dein erster Auftrag" },
              ].map((s, i) => (
                <li key={s.title} className={`rounded-lg border ${s.done ? "border-border bg-muted/50" : i === 1 ? "border-primary bg-accent/50" : "border-border"} p-3`}>
                  <s.icon className={`h-5 w-5 ${s.done ? "text-muted-foreground" : "text-accent-foreground"}`} />
                  <p className="mt-2 text-sm font-medium">{s.title}</p>
                  <p className="text-xs text-muted-foreground">{s.text}</p>
                  {i === 1 && <Button size="sm" className="mt-3 w-full">Jetzt hochladen</Button>}
                </li>
              ))}
            </ol>
          </section>
        </main>
      </div>
    </div>
  );
}

function Sidebar({ d, surface }: { d: DesignDirection; surface: string }) {
  const side = d.glass ? surface : "border border-sidebar-border";
  return (
    <aside aria-label="Menü" className={`min-w-0 rounded-xl bg-sidebar text-sidebar-foreground ${side} ${d.dense ? "p-2" : "p-3"} lg:sticky lg:top-40 lg:self-start`}>
      <p className="hidden lg:block px-2 pt-1 pb-3 text-sm font-semibold" style={{ fontFamily: d.fontHeading }}>Mitarbeiter-Portal</p>
      <ul className="flex lg:block gap-1 overflow-x-auto">
        {NAV.map((n) => (
          <li key={n.label} className="shrink-0">
            <span className={`flex items-center gap-2 rounded-md whitespace-nowrap ${d.dense ? "px-2 py-1.5 text-[13px]" : "px-2.5 py-2 text-sm"} ${n.active ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium" : ""}`}>
              <n.icon className="h-4 w-4 shrink-0" />
              <span className="lg:flex-1">{n.label}</span>
              {n.badge && <span className="rounded-full bg-primary text-primary-foreground text-[10px] font-semibold px-1.5 py-0.5">{n.badge}</span>}
            </span>
          </li>
        ))}
        <li className="shrink-0 lg:mt-3 lg:pt-3 lg:border-t lg:border-sidebar-border">
          <span className={`flex items-center gap-2 rounded-md whitespace-nowrap ${d.dense ? "px-2 py-1.5 text-[13px]" : "px-2.5 py-2 text-sm"}`}><Settings className="h-4 w-4 shrink-0" />Einstellungen</span>
        </li>
      </ul>
    </aside>
  );
}
