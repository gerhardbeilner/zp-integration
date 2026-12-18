import { ApplicantImportInput, type ApplicantImportResult } from "./applicant-import";
import { createPortalAccountForApplication } from "./portal-account.server";
import { sendPortalMail } from "./portal-mail.server";
import { sendCompanySms } from "./sms.server";
import { portalBaseFromTenantRow } from "./portal-notify.server";

/** One contact per invocation: bounded work, no fire-and-forget or automatic RPC retries. */
export async function importApplicant(db: any, raw: unknown): Promise<ApplicantImportResult> {
  const input = ApplicantImportInput.parse(raw);
  const { row, tenantId } = input;
  const baseResult = { email: row.email, mail: "not_attempted", sms: "not_attempted" } as const;
  const { data: tenant, error: tenantError } = await db.from("tenants")
    .select("id, name, domain, primary_domain, archived_at, is_active")
    .eq("id", tenantId).maybeSingle();
  if (tenantError || !tenant || tenant.archived_at || tenant.is_active === false) {
    throw new Error("Die Firma ist nicht verfügbar. Bitte eine aktive Firma wählen.");
  }
  const portalBase = portalBaseFromTenantRow(tenant);
  if (!portalBase) throw new Error("Für diese Firma fehlt die Portal-Domain. Bitte zuerst bei der Firma hinterlegen.");
  // Search all companies: never reassign old applicants or overwrite their account/password.
  const pattern = row.email.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: existing, error: duplicateError } = await db.from("applications")
    .select("id").ilike("email", pattern).limit(1);
  if (duplicateError) throw new Error("Vorhandene Bewerbungen konnten nicht geprüft werden. Es wurde nichts importiert.");
  if (existing?.length) return { ...baseResult, status: "duplicate", note: "Bereits vorhanden – unverändert, keine Nachricht verschickt." };

  const fullName = `${row.firstName} ${row.lastName}`;
  const { data: application, error: insertError } = await db.from("applications").insert({
    tenant_id: tenantId, email: row.email, first_name: row.firstName, last_name: row.lastName,
    full_name: fullName, phone: row.phone, status: "neu", booking_status: "none", flow_type: "classic",
    source_slug: "portal_import", lead_source: "portal_import", lead_mail_status: null,
    message: `Direktimport: ${input.fileName || "Eingefügter Text"}`,
  }).select("id").single();
  if (insertError?.code === "23505") return { ...baseResult, status: "duplicate", note: "Bereits importiert – keine weitere Nachricht verschickt." };
  if (insertError || !application) throw new Error("Die Bewerbung konnte nicht gespeichert werden. Bitte Server-Update und Verbindung prüfen.");

  let account;
  try {
    account = await createPortalAccountForApplication(db, {
      applicationId: application.id, tenantId, email: row.email, fullName, phone: row.phone, portalBase,
    });
  } catch {
    return { ...baseResult, status: "account_failed", note: "Bewerbung gespeichert, Kontoanlage fehlgeschlagen. Bitte in der Personenansicht prüfen." };
  }
  if (!account.access) return { ...baseResult, status: "account_failed", note: "Bewerbung gespeichert, aber kein neues Konto angelegt. Ein bestehendes Login bleibt unverändert; bitte in der Personenansicht prüfen." };
  const access = account.access;
  const company = String(tenant.name);
  // Same welcome channel and idempotency key as landing applications. No passwords in RPC results or URLs.
  const mail = await sendPortalMail({
    to: row.email, fullName, tenantId, applicationId: application.id, link: access.login_url,
    subject: `Willkommen bei ${company} – Ihre Zugangsdaten`, headline: "Ihr Portal-Zugang ist eingerichtet",
    intro: `Guten Tag ${row.firstName},\n\nIhr Zugang zum Mitarbeiter-Portal von ${company} ist eingerichtet.\n\nPortal: ${access.login_url}\nE-Mail: ${access.email}\nPasswort: ${access.password}\n\nBitte ändern Sie Ihr Passwort nach dem ersten Login. Im Portal vervollständigen Sie Ihren Arbeitsvertrag und laden Ihren Ausweis hoch. Ihre Freischaltung als Mitarbeiter erfolgt danach durch unser Team. Bei Fragen nutzen Sie den Portal-Chat.`,
    buttonLabel: "Jetzt einloggen", requestId: `portal-access-${application.id}`,
  }).catch(() => ({ ok: false }));
  const sms = await sendCompanySms(db, {
    tenantId, userId: account.userId, applicationId: application.id, phone: row.phone, kind: "portal_access",
    text: `${company}: Ihr Portal-Zugang ist eingerichtet: ${access.login_url} E-Mail: ${access.email} Passwort: ${access.password} Bitte Passwort nach dem Login ändern.`,
  }).catch(() => ({ status: "failed" as const }));
  return {
    email: row.email, status: "created", mail: mail.ok ? "sent" : "failed", sms: sms.status,
    ...(!mail.ok || sms.status !== "sent" ? { note: "Konto angelegt. Versand im Postfach/SMS-Bereich prüfen; SMS benötigt eine gültige Nummer und aktiviertes Twilio." } : {}),
  };
}
