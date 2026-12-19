/**
 * Mail-Modus: legt für einen neuen Bewerber sofort ein Portal-Konto an.
 * Bewerber werden nie manuell angenommen; die Freischaltung als Mitarbeiter bleibt beim Admin.
 */
import { generatePassword } from "./employee-password";
import { INITIAL_ONBOARDING_STATUS } from "./landing-application";

export interface PortalAccess { email: string; password: string; login_url: string }

export async function createPortalAccountForApplication(supabaseAdmin: any, input: {
  applicationId: string;
  email: string;
  fullName: string;
  phone: string | null;
  tenantId: string;
  portalBase: string;
}): Promise<{ access: PortalAccess | null; userId: string | null; reason?: string }> {
  const email = input.email.trim().toLowerCase();
  const password = generatePassword(10);
  const [first, ...rest] = input.fullName.trim().split(/\s+/);
  const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: input.fullName,
      first_name: first ?? "",
      last_name: rest.join(" "),
      tenant_id: input.tenantId,
      must_change_password: true,
    },
  });
  if (error || !created?.user?.id) {
    // Meist: Konto existiert bereits → keine neuen Zugangsdaten ausgeben.
    return { access: null, userId: null, reason: error?.message ?? "no_user" };
  }
  const uid = created.user.id as string;
  const profile = {
    user_id: uid,
    full_name: input.fullName,
    phone: input.phone,
    tenant_id: input.tenantId,
    application_id: input.applicationId,
    status: "registriert",
    onboarding_status: INITIAL_ONBOARDING_STATUS,
  };
  // last_seen_at leer lassen: "Portal betreten" zählt erst ab dem ersten echten Login.
  let { error: upErr } = await supabaseAdmin.from("profiles").upsert({ ...profile, last_seen_at: null }, { onConflict: "user_id" });
  if (upErr && /last_seen_at/.test(String(upErr.message))) {
    ({ error: upErr } = await supabaseAdmin.from("profiles").upsert(profile, { onConflict: "user_id" }));
  }
  if (upErr) {
    await supabaseAdmin.auth.admin.deleteUser(uid).catch(() => {});
    return { access: null, userId: null, reason: `profile: ${upErr.message}` };
  }
  await supabaseAdmin.from("applications").update({ user_id: uid }).eq("id", input.applicationId);
  try {
    await supabaseAdmin.from("activity_log").insert({
      action: "portal_konto_automatisch",
      entity_type: "profile",
      entity_id: uid,
      actor_id: uid,
      comment: `Portal-Konto bei Bewerbung automatisch angelegt (${email})`,
    });
  } catch { /* nicht kritisch */ }
  return { access: { email, password, login_url: `${input.portalBase.replace(/\/+$/, "")}/login` }, userId: uid };
}
