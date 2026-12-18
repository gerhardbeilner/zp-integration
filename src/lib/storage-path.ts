/**
 * Wandelt einen gespeicherten Datei-Verweis in einen reinen Pfad innerhalb des Buckets um.
 * Alte Einträge enthalten komplette Adressen mit einer früheren API-Domain
 * (z. B. https://api.mb-portal.com/storage/v1/object/sign/kyc-documents/…).
 * Diese werden unabhängig von der Domain auf den Pfad reduziert, damit sie frisch signiert werden.
 * Gibt null zurück, wenn eine fremde Adresse nicht zu diesem Bucket gehört.
 */
export function toStoragePath(raw: string | null | undefined, bucket: string): string | null {
  if (!raw) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) {
    return value.startsWith(`${bucket}/`) ? value.slice(bucket.length + 1) : value;
  }
  const esc = bucket.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = value.match(new RegExp(`/storage/v1/object/(?:public|sign|authenticated)/${esc}/([^?#]+)`));
  return m?.[1] ? decodeURIComponent(m[1]) : null;
}
