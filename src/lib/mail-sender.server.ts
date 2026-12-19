import { resolveMailSender, SENDER_TENANT_COLUMNS, type ResolvedSender } from "./mail-sender";

/** Absender einer Firma: eigener Eintrag, sonst Kontakt-E-Mail der Firma, sonst info@<Firmen-Domain>. */
export async function loadTenantSender(db: any, tenantId: string): Promise<ResolvedSender | null> {
  const [{ data: settings }, { data: tenant }] = await Promise.all([
    db.from("lead_mail_settings").select("tenant_id, sender_email, sender_name").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenants").select(SENDER_TENANT_COLUMNS).eq("id", tenantId).maybeSingle(),
  ]);
  return resolveMailSender(settings, tenant);
}
