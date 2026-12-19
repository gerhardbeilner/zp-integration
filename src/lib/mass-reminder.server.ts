import { portalEnteredAt } from "./applicant-funnel";
// Massen-Reminder-Zentrale: lädt, wer gerade an welcher Stelle hängt, und über welchen Kanal
// die Person erreichbar ist. Dieselbe Funktion liefert Vorschau, Start und die Prüfung direkt vor dem Versand.
import { isStuckStage, onboardingPosition, type StuckStage } from "./onboarding-position";
import { reminderPortalPath, type ReminderPerson } from "./mass-reminder";
import { fixEmailTypos, normalizeMailAddress } from "./lead-mailing";
import { normalizePhone } from "./portal-reminders";
import { portalBaseFromTenantRow } from "./portal-notify.server";
import { fetchAll } from "./fetch-all";
import { hasMailSender, withResolvedSenders } from "./mail-sender";

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i;
/** Wer in dieser Zeit schon über die Zentrale angeschrieben wurde, wird nicht erneut angeschrieben. */
export const REMIND_AGAIN_AFTER_HOURS = 24;

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function inChunks(db: any, table: string, cols: string, column: string, ids: string[]): Promise<any[]> {
  const out: any[] = [];
  for (const part of chunk(ids, 150)) {
    const { data, error } = await db.from(table).select(cols).in(column, part).limit(5000);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as any[]));
  }
  return out;
}

export async function loadReminderPeople(
  db: any,
  opts: { tenantId?: string | null; userIds?: string[] },
): Promise<ReminderPerson[]> {
  if (opts.userIds && opts.userIds.length === 0) return [];
  const profiles = await fetchAll<any>(() => {
    let q = db.from("profiles")
      .select("user_id, full_name, phone, tenant_id, status, last_seen_at, contract_signed_at, application_id, created_at")
      .not("tenant_id", "is", null)
      .in("status", ["registriert", "angenommen"])
      .order("created_at", { ascending: false })
      .order("user_id", { ascending: true });
    if (opts.tenantId) q = q.eq("tenant_id", opts.tenantId);
    if (opts.userIds) q = q.in("user_id", opts.userIds);
    return q;
  });
  if (!profiles.length) return [];
  const ids = profiles.map((p) => String(p.user_id));
  const sinceIso = new Date(Date.now() - REMIND_AGAIN_AFTER_HOURS * 3_600_000).toISOString();

  const [kyc, assignments, apps, roles, tenantsRes, sendersRes, msgsRes, optoutRes, recentRes] = await Promise.all([
    inChunks(db, "kyc_verifications", "user_id, status, created_at", "user_id", ids),
    inChunks(db, "task_assignments", "user_id", "user_id", ids),
    inChunks(db, "applications", "id, user_id, email, first_name, last_name, phone, created_at", "user_id", ids),
    inChunks(db, "user_roles", "user_id", "user_id", ids),
    db.from("tenants").select("*"),
    db.from("lead_mail_settings").select("tenant_id, sender_email"),
    db.from("lead_messages").select("peer_email").not("bounced_at", "is", null).limit(5000),
    db.from("sms_optout").select("phone").limit(10000),
    db.from("bulk_campaign_recipients").select("profile_id").eq("status", "sent").gte("sent_at", sinceIso).limit(10000),
  ]);

  const kycBy = new Map<string, { status: string; at: string }>();
  for (const k of kyc) {
    const prev = kycBy.get(k.user_id);
    if (!prev || prev.at < String(k.created_at ?? "")) kycBy.set(k.user_id, { status: String(k.status ?? ""), at: String(k.created_at ?? "") });
  }
  const hasAssignment = new Set(assignments.map((a) => String(a.user_id)));
  const appBy = new Map<string, any>();
  for (const a of apps) {
    const prev = appBy.get(a.user_id);
    if (!prev || String(prev.created_at ?? "") < String(a.created_at ?? "")) appBy.set(a.user_id, a);
  }
  // Team-Konten (Admin & Co.) sind nie Empfänger.
  const staff = new Set(roles.map((r) => String(r.user_id)));
  const tenantBy = new Map<string, any>(((tenantsRes.data ?? []) as any[]).map((t) => [String(t.id), t]));
  const senderTenants = new Set(withResolvedSenders((sendersRes.data ?? []) as any[], (tenantsRes.data ?? []) as any[]).filter((s) => s.tenant_id && hasMailSender(s)).map((s) => String(s.tenant_id)));
  const blockedMails = new Set(((msgsRes.data ?? []) as any[]).map((m) => normalizeMailAddress(m.peer_email)).filter(Boolean));
  const optedOut = new Set(((optoutRes.data ?? []) as any[]).map((o) => String(o.phone)));
  const recent = new Set(((recentRes.data ?? []) as any[]).map((r) => String(r.profile_id)));

  // Konten ohne verknüpfte Bewerbung: Adresse aus dem Login-Konto nachladen.
  const authMail = new Map<string, string>();
  if (profiles.some((p) => !appBy.get(p.user_id)?.email)) {
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) break;
      const batch: any[] = data?.users ?? [];
      for (const u of batch) if (u?.id && u?.email) authMail.set(String(u.id), String(u.email));
      if (batch.length < 1000) break;
    }
  }

  const people: ReminderPerson[] = [];
  const seenMail = new Set<string>();
  for (const p of profiles) {
    if (staff.has(p.user_id)) continue;
    const tenant = tenantBy.get(String(p.tenant_id));
    if (!tenant || tenant.archived_at || tenant.is_active === false) continue;
    const pos = onboardingPosition({
      hasAccount: true,
      profileStatus: p.status ?? null,
      lastSeenAt: portalEnteredAt(p.created_at, p.last_seen_at),
      contractSigned: !!p.contract_signed_at,
      kycStatus: kycBy.get(p.user_id)?.status ?? null,
      hasAssignment: hasAssignment.has(p.user_id),
    });
    if (!isStuckStage(pos.key)) continue;
    const stage: StuckStage = pos.key;
    const base = portalBaseFromTenantRow(tenant);
    if (!base) continue;
    const app = appBy.get(p.user_id);
    const nameParts = String(p.full_name ?? "").trim().split(/\s+/).filter(Boolean);
    const email = fixEmailTypos(String(app?.email ?? authMail.get(p.user_id) ?? "")).trim().toLowerCase();
    const normMail = normalizeMailAddress(email);
    const phone = normalizePhone(p.phone ?? app?.phone ?? null);

    let mailBlock: ReminderPerson["mailBlock"] = null;
    if (!email || !EMAIL_RE.test(email) || seenMail.has(normMail)) mailBlock = "keine_adresse";
    else if (blockedMails.has(normMail)) mailBlock = "abgemeldet_oder_unzustellbar";
    else if (!senderTenants.has(String(p.tenant_id))) mailBlock = "kein_absender";
    if (email) seenMail.add(normMail);

    let smsBlock: ReminderPerson["smsBlock"] = null;
    if (!phone) smsBlock = "keine_nummer";
    else if (!tenant.sms_enabled) smsBlock = "sms_aus";
    else if (optedOut.has(phone)) smsBlock = "sms_abgemeldet";

    people.push({
      userId: String(p.user_id),
      applicationId: app?.id ?? p.application_id ?? null,
      tenantId: String(p.tenant_id),
      stage,
      firstName: String(app?.first_name ?? "").trim() || (nameParts[0] ?? ""),
      lastName: String(app?.last_name ?? "").trim() || nameParts.slice(1).join(" "),
      company: String(tenant.name ?? ""),
      email: email || null,
      phone,
      portalLink: `${base}${reminderPortalPath(stage)}`,
      missing: pos.missing,
      mailBlock,
      smsBlock,
      recentlyReminded: recent.has(String(p.user_id)),
    });
  }
  return people;
}
