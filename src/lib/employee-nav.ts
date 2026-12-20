/** Pflicht-Ablauf nach der Bewerbung und was währenddessen erreichbar bleibt. */

export type FlowState = {
  profileComplete: boolean;
  contractPending: boolean;
  kycOpen: boolean;
  onboardingDone: boolean;
  /** Vom Admin freigeschaltet: Der Ausweis sperrt das Portal dann nicht mehr. */
  approved?: boolean;
};

/** Diese Seiten bleiben auch während des Pflicht-Ablaufs offen (Hilfe, Chat, Passwort ändern). */
export const FLOW_FREE_PATHS = ["/chat", "/faq", "/settings"];

const STEP_TITLES: Record<string, string> = {
  "/complete-profile": "Deine Daten",
  "/contract": "Arbeitsvertrag",
  "/verification": "Verifizierung",
  "/onboarding": "Einführung",
};

/** Erster offener Pflicht-Schritt oder null, wenn alles erledigt ist. */
export function flowTarget(s: FlowState): string | null {
  if (!s.profileComplete) return "/complete-profile";
  if (s.contractPending) return "/contract";
  // Die Freischaltung durch den Admin geht vor: Der Ausweis kann nachgereicht werden.
  if (s.kycOpen && !s.approved) return "/verification";
  if (!s.onboardingDone) return "/onboarding";
  return null;
}

export function flowStepTitle(target: string): string {
  return STEP_TITLES[target] ?? "Nächster Schritt";
}

export function isReachableDuringFlow(pathname: string, target: string): boolean {
  return pathname.startsWith(target) || FLOW_FREE_PATHS.some((p) => pathname.startsWith(p));
}

/** Im Menü steht nur, was beim Klick auch wirklich aufgeht. */
export function visibleNavItems<T extends { url: string; requiresActive: boolean }>(
  items: T[],
  opts: { isActive: boolean; target: string | null },
): T[] {
  return items.filter((i) => {
    if (i.requiresActive && !opts.isActive) return false;
    if (opts.target && !opts.isActive) return isReachableDuringFlow(i.url, opts.target);
    return true;
  });
}
