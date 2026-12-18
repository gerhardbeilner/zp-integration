/** Filtert Archiv- und verwaiste Datensätze aus den Admin-To-Dos heraus. */
export function buildActiveTenantIds(tenants: { id: string; archived_at?: string | null }[]): Set<string> {
  return new Set(tenants.filter((t) => !t.archived_at).map((t) => t.id));
}

export function filterActiveLandings<T extends { tenant_id?: string | null; archived_at?: string | null }>(
  landings: T[],
  activeTenantIds: Set<string>,
): T[] {
  return landings.filter((l) => !l.archived_at && Boolean(l.tenant_id) && activeTenantIds.has(l.tenant_id!));
}

export function isProfileForActiveTenant(
  profile: { tenant_id?: string | null },
  activeTenantIds: Set<string>,
): boolean {
  return Boolean(profile.tenant_id) && activeTenantIds.has(profile.tenant_id!);
}
/**
 * Firmen ohne aktive Landing Page fliegen aus den To-Dos, wenn sie überhaupt
 * Landing Pages hatten und alle archiviert sind. Firmen ganz ohne Landing bleiben.
 */
export function dropTenantsWithOnlyArchivedLandings(
  activeTenantIds: Set<string>,
  landings: { tenant_id?: string | null; archived_at?: string | null }[],
): Set<string> {
  const hasAny = new Set<string>();
  const hasActive = new Set<string>();
  for (const l of landings) {
    if (!l.tenant_id) continue;
    hasAny.add(l.tenant_id);
    if (!l.archived_at) hasActive.add(l.tenant_id);
  }
  return new Set([...activeTenantIds].filter((id) => !hasAny.has(id) || hasActive.has(id)));
}
