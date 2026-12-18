// Die drei Gestaltungsrichtungen für den Portal-Relaunch. Nur die Vorschau unter
// /design-vorschau liest sie; die gewählte Richtung wandert später nach src/styles.css.

export type DesignId = "obsidian" | "minimal" | "fintech";

export interface DesignDirection {
  id: DesignId;
  name: string;
  tagline: string;
  /** Semantische Farb- und Form-Tokens (oklch), gesetzt auf dem Vorschau-Rahmen. */
  tokens: Record<string, string>;
  fontSans: string;
  fontHeading: string;
  /** Hintergrund der gesamten Fläche (darf ein Verlauf sein). */
  canvas: string;
  glass: boolean;
  dense: boolean;
}

export const DESIGN_DIRECTIONS: DesignDirection[] = [
  {
    id: "obsidian",
    name: "Obsidian Glass",
    tagline: "Dunkel, edel, Milchglas-Flächen mit Smaragd-Akzent",
    fontSans: '"Manrope", ui-sans-serif, system-ui, sans-serif',
    fontHeading: '"Sora", "Manrope", ui-sans-serif, sans-serif',
    canvas:
      "radial-gradient(50rem 34rem at 12% -5%, oklch(0.42 0.09 165 / 0.35), transparent 60%), radial-gradient(46rem 32rem at 95% 10%, oklch(0.4 0.08 250 / 0.28), transparent 55%), linear-gradient(165deg, oklch(0.17 0.015 250), oklch(0.13 0.012 260) 60%, oklch(0.16 0.02 200))",
    glass: true,
    dense: false,
    tokens: {
      "--radius": "1rem",
      "--background": "oklch(0.15 0.014 255)",
      "--foreground": "oklch(0.96 0.006 200)",
      "--card": "oklch(1 0 0 / 0.055)",
      "--card-foreground": "oklch(0.96 0.006 200)",
      "--primary": "oklch(0.8 0.16 162)",
      "--primary-foreground": "oklch(0.18 0.03 165)",
      "--secondary": "oklch(1 0 0 / 0.08)",
      "--secondary-foreground": "oklch(0.94 0.006 200)",
      "--muted": "oklch(1 0 0 / 0.06)",
      "--muted-foreground": "oklch(0.76 0.015 220)",
      "--accent": "oklch(0.8 0.16 162 / 0.14)",
      "--accent-foreground": "oklch(0.88 0.13 162)",
      "--border": "oklch(1 0 0 / 0.12)",
      "--input": "oklch(1 0 0 / 0.16)",
      "--ring": "oklch(0.8 0.16 162 / 0.6)",
      "--sidebar": "oklch(1 0 0 / 0.04)",
      "--sidebar-foreground": "oklch(0.86 0.01 220)",
      "--sidebar-accent": "oklch(0.8 0.16 162 / 0.16)",
      "--sidebar-accent-foreground": "oklch(0.9 0.12 162)",
      "--sidebar-border": "oklch(1 0 0 / 0.1)",
      "--destructive": "oklch(0.72 0.17 25)",
      "--marker-green": "oklch(0.8 0.16 162)",
      "--marker-blue": "oklch(0.76 0.12 240)",
    },
  },
  {
    id: "minimal",
    name: "Clean Minimal",
    tagline: "Hell, ruhig, gestochen scharf – nichts lenkt ab",
    fontSans: '"Geist", ui-sans-serif, system-ui, sans-serif',
    fontHeading: '"Geist", ui-sans-serif, system-ui, sans-serif',
    canvas: "oklch(0.985 0.002 90)",
    glass: false,
    dense: false,
    tokens: {
      "--radius": "0.5rem",
      "--background": "oklch(0.985 0.002 90)",
      "--foreground": "oklch(0.2 0.006 270)",
      "--card": "oklch(1 0 0)",
      "--card-foreground": "oklch(0.2 0.006 270)",
      "--primary": "oklch(0.21 0.008 270)",
      "--primary-foreground": "oklch(0.985 0.002 90)",
      "--secondary": "oklch(0.96 0.003 90)",
      "--secondary-foreground": "oklch(0.25 0.006 270)",
      "--muted": "oklch(0.965 0.003 90)",
      "--muted-foreground": "oklch(0.5 0.008 270)",
      "--accent": "oklch(0.95 0.03 280)",
      "--accent-foreground": "oklch(0.42 0.17 280)",
      "--border": "oklch(0.915 0.004 90)",
      "--input": "oklch(0.88 0.004 90)",
      "--ring": "oklch(0.5 0.17 280 / 0.5)",
      "--sidebar": "oklch(0.975 0.003 90)",
      "--sidebar-foreground": "oklch(0.36 0.008 270)",
      "--sidebar-accent": "oklch(0.93 0.004 90)",
      "--sidebar-accent-foreground": "oklch(0.2 0.006 270)",
      "--sidebar-border": "oklch(0.915 0.004 90)",
      "--destructive": "oklch(0.55 0.21 27)",
      "--marker-green": "oklch(0.56 0.15 152)",
      "--marker-blue": "oklch(0.52 0.17 280)",
    },
  },
  {
    id: "fintech",
    name: "Fintech Dashboard",
    tagline: "Kompakt, kontrastreich, Zahlen im Mittelpunkt",
    fontSans: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif',
    fontHeading: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif',
    canvas: "oklch(0.965 0.008 250)",
    glass: false,
    dense: true,
    tokens: {
      "--radius": "0.375rem",
      "--background": "oklch(0.965 0.008 250)",
      "--foreground": "oklch(0.22 0.04 262)",
      "--card": "oklch(1 0 0)",
      "--card-foreground": "oklch(0.22 0.04 262)",
      "--primary": "oklch(0.52 0.2 258)",
      "--primary-foreground": "oklch(0.99 0.003 250)",
      "--secondary": "oklch(0.94 0.012 250)",
      "--secondary-foreground": "oklch(0.3 0.05 262)",
      "--muted": "oklch(0.95 0.01 250)",
      "--muted-foreground": "oklch(0.48 0.03 260)",
      "--accent": "oklch(0.93 0.04 255)",
      "--accent-foreground": "oklch(0.42 0.18 258)",
      "--border": "oklch(0.89 0.014 250)",
      "--input": "oklch(0.85 0.016 250)",
      "--ring": "oklch(0.52 0.2 258 / 0.5)",
      "--sidebar": "oklch(0.24 0.055 262)",
      "--sidebar-foreground": "oklch(0.86 0.02 255)",
      "--sidebar-accent": "oklch(0.52 0.2 258)",
      "--sidebar-accent-foreground": "oklch(0.99 0.003 250)",
      "--sidebar-border": "oklch(1 0 0 / 0.1)",
      "--destructive": "oklch(0.56 0.21 25)",
      "--marker-green": "oklch(0.6 0.15 155)",
      "--marker-blue": "oklch(0.52 0.2 258)",
    },
  },
];

export function getDesignDirection(id: string | undefined): DesignDirection {
  return DESIGN_DIRECTIONS.find((d) => d.id === id) ?? DESIGN_DIRECTIONS[0]!;
}
