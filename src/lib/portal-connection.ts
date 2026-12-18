/** Public configuration only: privileged keys never belong here. */
export function hasPortalConnection(url: string | undefined, key: string | undefined): boolean {
  if (!url?.trim() || !key?.trim()) return false;
  try { return new URL(url).protocol === "https:"; } catch { return false; }
}
export function isPortalConfigured(): boolean {
  return hasPortalConnection(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
}
