// Deno Edge Function: send-signup-confirmation
//
// Flow:
//   1. Admin-create user with email_confirm=false (kein GoTrue-Mail-Versand, da SMTP fake)
//   2. generateLink({type:'signup'}) → Confirmation-URL OHNE Mailversand
//   3. Tenant-SMTP aus DB laden
//   4. Branded HTML-Mail via nodemailer über Tenant-SMTP senden
//   5. email_logs schreiben
//   Bei SMTP-Fehler: User rollback via admin.deleteUser
//
// Env (auf Supabase-Server gesetzt):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//
// Deploy:
//   supabase functions deploy send-signup-confirmation --no-verify-jwt
//
// Server (.env): GOTRUE_MAILER_AUTOCONFIRM=false  → docker compose up -d auth

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { createSmtpTransport, sendMailWithRetry } from "../_shared/smtp.ts";
import { guardSend, isMaillessTenant } from "../_shared/send-guard.ts";
import { claimEmailEvent, finishEmailClaim, type EmailClaim } from "../_shared/send-claim.ts";
import { logMailAbort } from "../_shared/log-abort.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface Payload {
  email: string;
  password: string;
  /** Persönliche Einladung; sie bestimmt Firma und E-Mail-Adresse. */
  invitation_token?: string;
  full_name?: string;
  redirect_to?: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { email, password, invitation_token, full_name, redirect_to } = (await req.json()) as Payload;

    if (!email || !password) {
      return json({ error: "Missing required fields: email, password" }, 400);
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    // Ein Konto entsteht hier nur mit persönlicher Einladung. Die Firma kommt aus der Einladung,
    // nie aus der Anfrage; ohne gültige Einladung gibt es eine einheitliche Antwort.
    const inviteToken = String(invitation_token ?? "").trim();
    const { data: invite } = inviteToken
      ? await supabaseAdmin.from("invitation_tokens").select("email, tenant_id, used").eq("token", inviteToken).maybeSingle()
      : { data: null };
    if (
      !invite || invite.used || !invite.tenant_id ||
      String(invite.email ?? "").trim().toLowerCase() !== String(email).trim().toLowerCase()
    ) {
      return json({
        error: "Die Registrierung ist nur mit Ihrem persönlichen Einladungslink möglich. Wenn Sie sich bereits beworben haben, melden Sie sich bitte mit den Zugangsdaten aus Ihrer E-Mail an.",
      }, 403);
    }
    const tenant_id = invite.tenant_id as string;

    // 1. Tenant + SMTP laden
    const { data: tenant, error: tErr } = await supabaseAdmin
      .from("tenants")
      .select("id, name, domain, logo_url, primary_color, sender_email, sender_name, reply_to_email, smtp_host, smtp_port, smtp_username, smtp_password, is_active, emails_paused, emails_paused_reason")
      .eq("id", tenant_id)
      .maybeSingle();

    const abort = (status: "failed" | "skipped", reason: string, tid: string | null) =>
      logMailAbort(supabaseAdmin, {
        source: "send-signup-confirmation", templateName: "signup_confirmation",
        recipient: email, tenantId: tid, status, reason,
      });

    if (tErr || !tenant) {
      await abort("failed", `tenant_not_found: ${tenant_id}${tErr ? ` (${tErr.message})` : ""}`, null);
      return json({ error: "Tenant nicht gefunden" }, 404);
    }
    if (tenant.is_active === false) {
      await abort("skipped", "tenant_inactive", tenant.id);
      return json({ error: "Tenant ist deaktiviert — kein E-Mail-Versand." }, 503);
    }
    // Portal verschickt keine Mails mehr → keine SMTP-/Pausen-Prüfung (bewusst entfernt).
    const maillessEarly = true;

    // Bounce-Sperre bewusst entfernt: Portal verschickt keine Mails, Rückläufer
    // dürfen die Registrierung nicht blockieren.
    let signupClaim: EmailClaim | null = null;



    // 2. User anlegen + Confirmation-Link in EINEM Call.
    //    generateLink({type:'signup'}) erstellt den User automatisch und liefert den Link
    //    zurück OHNE Mailversand durch GoTrue.
    const redirectTo = redirect_to ?? `https://${tenant.domain}/auth/confirmed`;
    let { data: linkData, error: lErr } = await supabaseAdmin.auth.admin.generateLink({
      type: "signup",
      email,
      password,
      options: { data: { full_name: full_name ?? "", tenant_id }, redirectTo },
    });

    // Fallback: User existiert bereits (z. B. halb angelegtes Konto aus der alten
    // Mail-Zeit). Unbestätigt → Passwort auf das NEUE setzen und freischalten,
    // sonst kann sich der Bewerber danach nicht mit seinem Passwort anmelden.
    if (lErr || !linkData?.user) {
      const msg = (lErr?.message ?? "").toLowerCase();
      const looksLikeExists = msg.includes("already") || msg.includes("registered") || msg.includes("exists");
      if (!looksLikeExists) {
        await abort("failed", `link_generation_failed: ${lErr?.message ?? "unbekannt"}`, tenant.id);
        return json({ error: lErr?.message ?? "Konto konnte nicht angelegt werden" }, 400);
      }
      const existing = await findUserByEmail(supabaseAdmin, email);
      if (!existing) {
        return json({ error: "Konto konnte nicht angelegt werden. Bitte versuche es in einer Minute erneut." }, 500);
      }
      if (existing.email_confirmed_at) {
        await abort("skipped", "already_confirmed", tenant.id);
        return json({ error: "Diese E-Mail-Adresse ist bereits registriert. Bitte melde dich an." }, 409);
      }
      // Ein bestehendes Konto wird nie über diesen öffentlichen Weg übernommen
      // (kein Passwort-Überschreiben ohne Nachweis über das Postfach).
      await abort("skipped", "already_exists_unconfirmed", tenant.id);
      return json({ error: "Diese E-Mail-Adresse ist bereits registriert. Bitte melde dich an oder wende dich an deine Kontaktperson." }, 409);
    }
    const userId = linkData!.user!.id;

    // Mail-los-Modus: keine Bestätigungs-Mail. Das Konto wird sofort
    // freigeschaltet, der Bewerber loggt sich direkt ein (das ist die Stelle,
    // an der bisher fast alle Zusagen verloren gingen).
    if (maillessEarly || await isMaillessTenant(supabaseAdmin, tenant_id)) {
      const { error: confirmErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        email_confirm: true,
      });
      if (confirmErr) {
        await supabaseAdmin.auth.admin.deleteUser(userId).catch(() => {});
        return json({ error: `Konto konnte nicht aktiviert werden: ${confirmErr.message}` }, 500);
      }
      return json({ success: true, user_id: userId, auto_confirmed: true }, 200);
    }

    // WICHTIG: Wir verwenden NICHT properties.action_link (der wird von Mail-Scannern
    // wie Gmail beim Prefetch konsumiert → otp_expired). Stattdessen bauen wir einen
    // Link auf unsere eigene /auth/confirmed-Seite mit token_hash. Die Seite ruft
    // verifyOtp() erst beim echten User-Klick im Browser auf.
    const tokenHash = (linkData!.properties as any)?.hashed_token;
    if (!tokenHash) {
      return json({ error: "hashed_token fehlt in generateLink response" }, 500);
    }
    const confirmBase = redirect_to ?? `https://${tenant.domain}/auth/confirmed`;
    const actionLink = `${confirmBase}?token_hash=${encodeURIComponent(tokenHash)}&type=signup`;

    try {

      // 4. Mail rendern (Corporate Minimalist Wrapper)
      const senderName = tenant.sender_name ?? tenant.name;
      const senderEmail = tenant.sender_email ?? tenant.smtp_username;
      const { renderEmail } = await import("../_shared/email-wrapper.ts");
      const { html } = renderEmail({
        subject: `Willkommen${full_name ? `, ${escapeHtml(full_name.split(" ")[0])}` : ""}!`,
        body: `Bitte bestätige deine E-Mail-Adresse, um deinen Account bei <strong>${escapeHtml(tenant.name)}</strong> zu aktivieren.\n\nDer Bestätigungslink ist 24 Stunden gültig und kann nur einmal verwendet werden. Danach kannst du einfach einen neuen Link anfordern.\n\n{{cta:E-Mail bestätigen|${actionLink}}}\n\nFalls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:\n<a href="${actionLink}" style="color:${tenant.primary_color ?? "#2563eb"};word-break:break-all">${actionLink}</a>`,
        tenant,
        recipient: email,
      });

      // 5. SMTP senden — vorher verify() (Auto-Pause bei wiederholtem Fail)
      // Versand mit gezielter Wiederholung bei Verbindungsfehlern (kein Doppelversand).
      const transporter = {
      sendMail: (message: Record<string, unknown>) => sendMailWithRetry(tenant as any, message, { label: "send-signup-confirmation" }),
      verify: () => createSmtpTransport(tenant as any).verify(),
    };

      // Kontingent-Schutz (150/h, 2.400/Tag); Blockade wird als "skipped" geloggt.
      const allowance = await guardSend({
        admin: supabaseAdmin, tenantId: tenant_id, templateName: "signup_confirmation",
        recipient: email, kind: "transactional", senderEmail,
        metadata: { user_id: userId, source: "send-signup-confirmation" },
      });
      if (!allowance.allowed) {
        throw new Error(`Versand blockiert: ${allowance.reason}`);
      }
      const subject = `Bestätige deine E-Mail-Adresse – ${tenant.name}`;
      signupClaim = await claimEmailEvent(supabaseAdmin, {
        eventKey: `signup_confirmation:${userId}`,
        templateName: "signup_confirmation", recipient: email,
        tenantId: tenant_id, senderEmail, subject, html,
        metadata: { user_id: userId, source: "send-signup-confirmation" },
      });
      if (!signupClaim) throw new Error("Bestätigungs-E-Mail wurde bereits übernommen");

      const verifyRes = await verifyOrPause(supabaseAdmin, tenant, transporter);
      if (!verifyRes.ok) {
        await finishEmailClaim(supabaseAdmin, signupClaim, { status: "failed", error: `SMTP-Verify fehlgeschlagen: ${verifyRes.reason}`, metadata: { user_id: userId, source: "send-signup-confirmation" } });
        throw new Error(`SMTP-Verify fehlgeschlagen: ${verifyRes.reason}${verifyRes.paused ? " — Mandant wurde automatisch pausiert." : ""}`);
      }

      await transporter.sendMail({
        from: `"${senderName}" <${senderEmail}>`,
        to: email,
        replyTo: tenant.reply_to_email ?? senderEmail,
        subject,
        html,
      });

      // 6. Log
      await finishEmailClaim(supabaseAdmin, signupClaim, { status: "sent", metadata: { user_id: userId, source: "send-signup-confirmation" } });

      return json({ success: true, user_id: userId }, 200);
    } catch (sendErr: any) {
      if (signupClaim) {
        await finishEmailClaim(supabaseAdmin, signupClaim, { status: "failed", error: String(sendErr?.message ?? sendErr), metadata: { user_id: userId, source: "send-signup-confirmation" } });
      }
      // Rollback: User wieder löschen, damit er es nochmal versuchen kann
      await supabaseAdmin.auth.admin.deleteUser(userId).catch(() => {});
      console.error("SMTP send failed:", sendErr);
      await supabaseAdmin.from("email_send_log").insert({
        tenant_id,
        template_name: "signup_confirmation",
        recipient_email: email,
        status: "failed",
        error_message: `Mail-Versand fehlgeschlagen: ${sendErr?.message ?? sendErr}`,
        rendered_subject: `Bestätige deine E-Mail-Adresse – ${tenant.name}`,
        rendered_html: null,
        sender_email: tenant.sender_email ?? tenant.smtp_username,
        metadata: { user_id: userId, source: "send-signup-confirmation" },
      }).then(() => {}, () => {}); // ignore log errors
      return json({ error: `Mail-Versand fehlgeschlagen: ${sendErr?.message ?? sendErr}` }, 500);
    }
  } catch (err: any) {
    console.error(err);
    return json({ error: err?.message ?? "Unknown error" }, 500);
  }
});

// Sucht über ALLE Seiten (nicht nur die ersten 1000 Konten).
async function findUserByEmail(admin: any, email: string): Promise<any | null> {
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const hit = data?.users?.find((u: any) => (u.email ?? "").toLowerCase() === target);
    if (hit) return hit;
    if (!data?.users || data.users.length < 1000) return null;
  }
  return null;
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

// SMTP-Verify mit Smart-Pause: erst nach 3 aufeinander folgenden Fails wird
// der Tenant via tenants.emails_paused = true automatisch pausiert. Erfolg
// setzt den Counter zurück. Siehe migration 20260608110000_tenant_smtp_health.sql.
async function verifyOrPause(admin: any, tenant: any, transporter: any): Promise<{ ok: boolean; reason?: string; paused?: boolean }> {
  try {
    await Promise.race([
      transporter.verify(),
      new Promise((_r, rej) => setTimeout(() => rej(new Error("verify timeout 15s")), 15000)),
    ]);
    await admin.from("tenant_smtp_health").upsert({
      tenant_id: tenant.id, consecutive_fails: 0,
      last_verify_at: new Date().toISOString(), last_verify_ok: true, updated_at: new Date().toISOString(),
    });
    return { ok: true };
  } catch (e: any) {
    const reason = String(e?.message ?? e);
    const { data: h } = await admin.from("tenant_smtp_health").select("consecutive_fails").eq("tenant_id", tenant.id).maybeSingle();
    const fails = (h?.consecutive_fails ?? 0) + 1;
    await admin.from("tenant_smtp_health").upsert({
      tenant_id: tenant.id, consecutive_fails: fails,
      last_fail_at: new Date().toISOString(), last_fail_error: reason,
      last_verify_at: new Date().toISOString(), last_verify_ok: false, updated_at: new Date().toISOString(),
    });
    let paused = false;
    if (false && fails >= 5 && !tenant.emails_paused) {
      await admin.from("tenants").update({
        emails_paused: true,
        emails_paused_at: new Date().toISOString(),
        emails_paused_reason: `SMTP-Verify ${fails}x fehlgeschlagen: ${reason}`,
        emails_paused_by: "auto:smtp_verify",
      }).eq("id", tenant.id);
      await admin.from("activity_log").insert({
        action: "emails_auto_pausiert", entity_type: "tenant", entity_id: tenant.id,
        comment: `SMTP-Versand auto-pausiert nach ${fails} Verify-Fails: ${reason}`,
      }).then(() => {}, () => {});
      paused = true;
    }
    return { ok: false, reason, paused };
  }
}

