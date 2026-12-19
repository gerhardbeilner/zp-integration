import { portalEnteredAt } from "./applicant-funnel";
// Lädt vor jeder KI-Antwort den aktuellen Stand der Person (Bewerbungsweg) und das Firmen-Wissen.
// Genutzt von Chat- und Postfach-Vorschlägen, damit beide denselben Kontext sehen.
import { onboardingPosition, type OnboardingPosition } from "./onboarding-position";
import { buildFaqBlock, buildStatusBlock, normalizeFaqEntries, type FaqEntry } from "./reply-context";

export interface ReplyContextQuery {
  userId?: string | null;
  profileId?: string | null;
  applicationId?: string | null;
  email?: string | null;
  tenantId?: string | null;
}

export interface ReplyContext {
  statusBlock: string;
  faqBlock: string;
  companyName: string;
  tenantStyle: string | null;
  teamNotes: string | null;
  email: string;
  userId: string | null;
  position: OnboardingPosition | null;
}

const rows = (res: { data?: unknown } | null | undefined): any[] => (Array.isArray(res?.data) ? (res!.data as any[]) : []);

export async function loadReplyContext(db: any, q: ReplyContextQuery): Promise<ReplyContext> {
  const safe = async <T,>(p: PromiseLike<T>): Promise<T | null> => { try { return await p; } catch { return null; } };
  const profileCols = "id, user_id, full_name, status, onboarding_status, created_at, last_seen_at, contract_signed_at, employment_type, employment_start_date, tenant_id, application_id";
  const appCols = "id, user_id, first_name, last_name, full_name, email, status, tenant_id, created_at";

  let profile: any = null;
  let app: any = null;
  if (q.userId) profile = (await safe(db.from("profiles").select(profileCols).eq("user_id", q.userId).maybeSingle()) as any)?.data ?? null;
  if (!profile && q.profileId) {
    profile = (await safe(db.from("profiles").select(profileCols).eq("id", q.profileId).maybeSingle()) as any)?.data
      ?? (await safe(db.from("profiles").select(profileCols).eq("user_id", q.profileId).maybeSingle()) as any)?.data ?? null;
  }
  const appId = q.applicationId ?? profile?.application_id ?? null;
  if (appId) app = (await safe(db.from("applications").select(appCols).eq("id", appId).maybeSingle()) as any)?.data ?? null;
  if (!app && q.email) {
    app = rows(await safe(db.from("applications").select(appCols).ilike("email", q.email.trim()).order("created_at", { ascending: false }).limit(1)) as any)[0] ?? null;
  }
  if (!profile && app?.user_id) profile = (await safe(db.from("profiles").select(profileCols).eq("user_id", app.user_id).maybeSingle()) as any)?.data ?? null;

  const userId: string | null = profile?.user_id ?? null;
  const tenantId: string | null = profile?.tenant_id ?? app?.tenant_id ?? q.tenantId ?? null;

  const [tenantRes, kycRes, assignRes, bookingRes, onboardingFaqRes, chatFaqRes, settingsRes] = await Promise.all([
    tenantId ? safe(db.from("tenants").select("*").eq("id", tenantId).maybeSingle()) : null,
    userId ? safe(db.from("kyc_verifications").select("status, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(1)) : null,
    userId ? safe(db.from("task_assignments").select("status, created_at, release_at, task_templates(title)").eq("user_id", userId).order("created_at", { ascending: false }).limit(5)) : null,
    userId ? safe(db.from("bookings").select("booking_date, booking_time, status").eq("user_id", userId).order("created_at", { ascending: false }).limit(1)) : null,
    safe(db.from("onboarding_faqs").select("tenant_id, question, answer, sort_order").eq("is_active", true).order("sort_order", { ascending: true }).limit(100)),
    safe(db.from("chat_faq").select("question, answer").eq("is_active", true).order("sort_order", { ascending: true }).limit(20)),
    safe(db.from("system_settings").select("default_system_prompt").eq("id", 1).maybeSingle()),
  ]);

  const tenant: any = (tenantRes as any)?.data ?? null;
  const companyName = String(tenant?.name ?? "");
  const assignments = rows(assignRes as any);
  const position = profile
    ? onboardingPosition({
        hasAccount: true,
        profileStatus: profile.status ?? null,
        lastSeenAt: portalEnteredAt(profile.created_at, profile.last_seen_at),
        contractSigned: !!profile.contract_signed_at,
        kycStatus: rows(kycRes as any)[0]?.status ?? null,
        hasAssignment: assignments.length > 0,
      })
    : app
      ? onboardingPosition({ hasAccount: false, profileStatus: null, lastSeenAt: null, contractSigned: false, kycStatus: null, hasAssignment: false })
      : null;

  const extraLines: string[] = [];
  if (profile?.employment_type) extraLines.push(`Beschäftigungsmodell: ${profile.employment_type}`);
  if (profile?.employment_start_date) extraLines.push(`Startdatum: ${profile.employment_start_date}`);
  for (const a of assignments) {
    extraLines.push(`Auftrag „${a?.task_templates?.title ?? "Auftrag"}“: Status ${a.status}${a.release_at ? `, freigeschaltet ab ${a.release_at}` : ""}`);
  }
  const b = rows(bookingRes as any)[0];
  if (b) extraLines.push(`Letzter Termin: ${b.booking_date ?? "?"} ${b.booking_time ?? ""} (${b.status})`);

  const name = String(profile?.full_name ?? app?.full_name ?? [app?.first_name, app?.last_name].filter(Boolean).join(" ") ?? "").trim();
  const statusBlock = buildStatusBlock({
    name,
    companyName,
    role: profile ? (profile.status === "angenommen" ? "mitarbeiter" : "bewerber") : app ? "bewerber" : "unbekannt",
    position,
    extraLines,
  });

  const toEntries = (list: any[]): FaqEntry[] => list.map((f) => ({ question: String(f.question ?? "").trim(), answer: String(f.answer ?? "").trim() })).filter((f) => f.question && f.answer);
  const onboardingFaqs = rows(onboardingFaqRes as any);
  const faqBlock = buildFaqBlock([
    normalizeFaqEntries(tenant?.ai_faq_entries),
    toEntries(onboardingFaqs.filter((f) => tenantId && f.tenant_id === tenantId)),
    toEntries(onboardingFaqs.filter((f) => !f.tenant_id)),
    toEntries(rows(chatFaqRes as any)),
  ]);

  return {
    statusBlock,
    faqBlock,
    companyName,
    tenantStyle: tenant?.ai_language_style ?? null,
    teamNotes: (settingsRes as any)?.data?.default_system_prompt ?? null,
    email: String(app?.email ?? q.email ?? ""),
    userId,
    position,
  };
}
