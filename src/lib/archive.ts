/** Visibility filtering never alters stored records or ownership. */
export function visibleInArchive<T extends { archived_at?: string | null }>(rows: T[], showArchive: boolean): T[] {
  return rows.filter((row) => Boolean(row.archived_at) === showArchive);
}