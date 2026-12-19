import { missingImprintFields } from "./portal-legal";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { evaluateContractReadiness, isNewCompanyForContractWarnings, isProfileCompleteForContract, type ContractReadinessResult } from "./onboarding-checks";
import { buildActiveTenantIds, dropTenantsWithOnlyArchivedLandings, filterActiveLandings, isProfileForActiveTenant } from "./admin-todo-filter";
import { hasMailSender, withResolvedSenders } from "./mail-sender";

export interface AdminTodoItem {
  id: string;
  scope: "tenant" | "employee";
  severity: "block" | "warn";
  title: string;
  detail: string;
  href: string;
  tenantId?: string | null;
  tenantName?: string | null;
  userId?: string | null;
  employeeName?: string | null;
  canRegenerateContract?: boolean;
}

export interface EmployeeContractStatusSummary {
  userId: string;
  readiness: ContractReadinessResult;
}

async function assertAdmin(supabase: any, userId: string) {
  const { data: isAdmin } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (!isAdmin) throw new Error("Kein Admin-Zugriff.");
}

export const getAdminTodos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: AdminTodoItem[]; totalBlocking: number; totalWarnings: number }> => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const [tenantsRes, templatesRes, landingRes, profilesRes, contractsRes, mailSettingsRes] = await Promise.all([
      db
        .from("tenants")
        .select(
          "id, name, domain, primary_domain, archived_at, created_at, company_email, logo_url, company_address, company_city, company_ceo_name, company_signature_url, company_register_court, company_register_number, company_phone, team_leader_name, team_leader_avatar_url, allowed_employment_types",
        )
        .order("name"),
      db.from("contract_templates").select("id, tenant_id, employment_type, updated_at"),
      db.from("landing_pages").select("id, tenant_id, company_name, impressum_data, updated_at, archived_at").limit(1000),
      db
        .from("profiles")
        .select("user_id, full_name, tenant_id, birth_date, street, zip_code, city, employment_type, employment_start_date, contract_signed_at, contract_opened_at, status")
        .neq("status", "deaktiviert")
        .limit(500),
      db
        .from("employee_contracts")
        .select("id, user_id, tenant_id, generated_content, company_signature_url, signed_at, contract_opened_at, updated_at")
        .limit(500),
      db
        .from("lead_mail_settings")
        .select("tenant_id, sender_email")
        .limit(200),
    ]);

    const allTenants: any[] = tenantsRes.data ?? [];
    // Mitarbeiter bleiben sichtbar, solange die Firma selbst nicht archiviert ist.
    const employeeTenantIds = buildActiveTenantIds(allTenants);
    const activeTenantIds = dropTenantsWithOnlyArchivedLandings(employeeTenantIds, landingRes.data ?? []);
    const tenants = allTenants.filter((t) => activeTenantIds.has(t.id));
    const templates: any[] = (templatesRes.data ?? []).filter((tpl: any) => tpl.tenant_id && activeTenantIds.has(tpl.tenant_id));
    const landings: any[] = filterActiveLandings(landingRes.data ?? [], activeTenantIds);
    const profiles: any[] = profilesRes.data ?? [];
    const contracts: any[] = contractsRes.data ?? [];
    const mailSettings: any[] = (mailSettingsRes.data ?? []).filter((m: any) => m.tenant_id && activeTenantIds.has(m.tenant_id));

    const tenantById = new Map<string, any>(tenants.map((t) => [t.id, t]));
    const contractByUser = new Map<string, any>(contracts.map((c) => [c.user_id, c]));
    const mailByTenant = new Map<string, any>(withResolvedSenders(mailSettings, allTenants).map((m) => [m.tenant_id, m]));
    const items: AdminTodoItem[] = [];

    // 1) Firmen-Prüfungen
    for (const t of tenants) {
      const missingLegal = missingImprintFields(t);
      if (missingLegal.length) items.push({ id: `tenant-legal-${t.id}`, scope: "tenant", severity: "warn", title: `${t.name}: Impressum unvollständig`, detail: `Fehlt: ${missingLegal.join(", ")}.`, href: "/admin/tenants", tenantId: t.id, tenantName: t.name });
      const allowed: string[] = Array.isArray(t.allowed_employment_types) && t.allowed_employment_types.length > 0
        ? t.allowed_employment_types
        : ["minijob"];

      if (!t.company_signature_url?.trim()) {
        items.push({
          id: `tenant-sig-${t.id}`,
          scope: "tenant",
          severity: "block",
          title: `${t.name}: Arbeitgeber-Unterschrift fehlt`,
          detail: "Ohne Firmen-Unterschrift werden Verträge für neue Mitarbeiter zurückgehalten.",
          href: "/admin/tenants",
          tenantId: t.id,
          tenantName: t.name,
        });
      }

      if (!t.company_register_number?.trim() && !t.company_register_court?.trim()) {
        items.push({
          id: `tenant-hrb-${t.id}`,
          scope: "tenant",
          severity: "block",
          title: `${t.name}: Handelsregister fehlt`,
          detail: "Handelsregister-Nummer und Registergericht bitte unter Firmen hinterlegen.",
          href: "/admin/tenants",
          tenantId: t.id,
          tenantName: t.name,
        });
      }

      const missingBasic = [!t.company_address?.trim() && "Adresse", !t.company_ceo_name?.trim() && "Geschäftsführer"].filter(Boolean);
      if (missingBasic.length > 0) {
        items.push({
          id: `tenant-basic-${t.id}`,
          scope: "tenant",
          severity: "block",
          title: `${t.name}: Firmendaten unvollständig`,
          detail: `Fehlt: ${missingBasic.join(", ")}.`,
          href: "/admin/tenants",
          tenantId: t.id,
          tenantName: t.name,
        });
      }

      if (!t.team_leader_name?.trim() || t.team_leader_name.trim() === "Teamleiter" || !t.team_leader_avatar_url?.trim()) {
        items.push({
          id: `tenant-leader-${t.id}`,
          scope: "tenant",
          severity: "warn",
          title: `${t.name}: Ansprechpartner unvollständig`,
          detail: !t.team_leader_avatar_url?.trim()
            ? "Foto für den Teamleiter fehlt – ein echtes Foto schafft Vertrauen im Onboarding."
            : "Name steht noch auf „Teamleiter“.",
          href: "/admin/tenants",
          tenantId: t.id,
          tenantName: t.name,
        });
      }

      if (!t.logo_url?.trim()) {
        items.push({
          id: `tenant-logo-${t.id}`,
          scope: "tenant",
          severity: "warn",
          title: `${t.name}: Firmenlogo fehlt`,
          detail: "Ohne Logo wirken Portal und E-Mails weniger einheitlich.",
          href: "/admin/tenants",
          tenantId: t.id,
          tenantName: t.name,
        });
      }

      const ms = mailByTenant.get(t.id);
      if (!hasMailSender(ms)) {
        items.push({
          id: `tenant-sender-${t.id}`,
          scope: "tenant",
          severity: "warn",
          title: `${t.name}: Kein E-Mail-Absender möglich`,
          detail: "Für diese Firma ist weder eine Domain noch eine Absender-Adresse hinterlegt – sie kann keine Mails versenden.",
          href: "/admin/settings?section=mail",
          tenantId: t.id,
          tenantName: t.name,
        });
      }

      // Abgleich mit Landing-Impressum (falls vorhanden)
      const landing = landings.find((l) => l.tenant_id === t.id && l.impressum_data);
      if (landing?.impressum_data && typeof landing.impressum_data === "object") {
        const imp = landing.impressum_data as Record<string, string | undefined>;
        const mismatches: string[] = [];
        if (imp["hrb"] && t.company_register_number && imp["hrb"].trim() !== t.company_register_number.trim()) {
          mismatches.push("Handelsregister");
        }
        if (imp["ceo"] && t.company_ceo_name && imp["ceo"].trim() !== t.company_ceo_name.trim()) {
          mismatches.push("Geschäftsführer");
        }
        if (imp["phone"] && t.company_phone && imp["phone"].trim() !== t.company_phone.trim()) {
          mismatches.push("Telefon");
        }
        if (mismatches.length > 0) {
          items.push({
            id: `tenant-imp-${t.id}`,
            scope: "tenant",
            severity: "warn",
            title: `${t.name}: Abweichung zum Impressum`,
            detail: `Stimmt nicht mit der Landing-Seite überein: ${mismatches.join(", ")}.`,
            href: "/admin/tenants",
            tenantId: t.id,
            tenantName: t.name,
          });
        }
      }
    }

    // 2) Mitarbeiter-Vertragsprüfungen (nur unsignierte)
    for (const p of profiles) {
      if (!isProfileForActiveTenant(p, employeeTenantIds)) continue;
      if (p.contract_signed_at) continue;
      const t = p.tenant_id ? tenantById.get(p.tenant_id) : null;

      if (!isProfileCompleteForContract(p)) {
        items.push({
          id: `emp-incomplete-${p.user_id}`,
          scope: "employee",
          severity: "warn",
          title: `${p.full_name || "Mitarbeiter"}: Konto angelegt, Daten fehlen`,
          detail: "Registriert, aber persönliche Angaben für den Vertrag noch nicht ausgefüllt.",
          href: `/admin/personen/${p.user_id}`,
          tenantId: p.tenant_id,
          tenantName: t?.name ?? null,
          userId: p.user_id,
          employeeName: p.full_name || "Mitarbeiter",
        });
        continue;
      }

      const c = contractByUser.get(p.user_id);
      const readiness = evaluateContractReadiness({
        signedAt: p.contract_signed_at ?? c?.signed_at ?? null,
        openedAt: p.contract_opened_at ?? c?.contract_opened_at ?? null,
        companySignatureUrl: c?.company_signature_url ?? t?.company_signature_url ?? null,
        companyRegisterNumber: t?.company_register_number ?? null,
        companyRegisterCourt: t?.company_register_court ?? null,
        companyAddress: t?.company_address ?? null,
        companyCeoName: t?.company_ceo_name ?? null,
        generatedContent: c?.generated_content ?? null,
        contractUpdatedAt: c?.updated_at ?? null,
      });

      if (readiness.state === "blocked" && isNewCompanyForContractWarnings((t as { created_at?: string | null } | undefined)?.created_at)) {
        items.push({
          id: `emp-contract-${p.user_id}`,
          scope: "employee",
          severity: "block",
          title: `${t?.name ?? "Firma"}: Vertragsdaten fehlen (${p.full_name || "Mitarbeiter"})`,
          detail: readiness.blockReasons.join(" · "),
          href: `/admin/personen/${p.user_id}`,
          tenantId: p.tenant_id,
          tenantName: t?.name ?? null,
          userId: p.user_id,
          employeeName: p.full_name || "Mitarbeiter",
          canRegenerateContract: Boolean(c),
        });
      }
    }

    // 3) Onboarding fertig → Admin schaltet frei (Bewerber warten sonst ohne Aufträge).
    try {
      const ready = profiles.filter((p) => p.contract_signed_at && p.status !== "angenommen" && isProfileForActiveTenant(p, employeeTenantIds));
      if (ready.length) {
        const { data: kycRows } = await db
          .from("kyc_verifications")
          .select("user_id, status")
          .in("user_id", ready.map((p) => p.user_id));
        const idDone = new Set(
          (kycRows ?? [])
            .filter((k: any) => k.status && !["nicht_gestartet", "abgelehnt"].includes(String(k.status)))
            .map((k: any) => k.user_id as string),
        );
        for (const p of ready) {
          if (!idDone.has(p.user_id)) continue;
          const t = tenants.find((x) => x.id === p.tenant_id);
          items.push({
            id: `emp-activate-${p.user_id}`,
            scope: "employee",
            severity: "warn",
            title: `${p.full_name || "Mitarbeiter"}: Onboarding fertig, bitte freischalten`,
            detail: "Vertrag unterschrieben und Ausweis hochgeladen. Nach der Freischaltung geht automatisch die Willkommens-Nachricht raus.",
            href: "/admin/mitarbeiter",
            tenantId: p.tenant_id,
            tenantName: t?.name ?? null,
            userId: p.user_id,
            employeeName: p.full_name || "Mitarbeiter",
          });
        }
      }
    } catch (e) { console.warn("[admin-todo] activation check failed", e); }

    const totalBlocking = items.filter((i) => i.severity === "block").length;
    const totalWarnings = items.filter((i) => i.severity === "warn").length;
    return { items, totalBlocking, totalWarnings };
  });

/**
 * Ersetzt einen noch unsignierten Mitarbeiter-Vertrag mit der aktuellen Firmen-Vorlage
 * und sendet dem Mitarbeiter im Chat „Ihr Vertrag ist bereit“, sobald nichts mehr fehlt.
 */
export const regenerateUnsignedContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId: string }) => {
    if (!input?.userId) throw new Error("userId erforderlich");
    return input;
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: profile } = await db
      .from("profiles")
      .select("user_id, full_name, tenant_id, team_leader_id, contract_signed_at")
      .eq("user_id", data.userId)
      .maybeSingle();

    if (!profile) throw new Error("Mitarbeiter nicht gefunden.");
    if (profile.contract_signed_at) {
      throw new Error("Bereits unterschriebene Verträge werden nicht überschrieben.");
    }

    // Unsignierten Cache-Eintrag entfernen, damit der Mitarbeiter beim nächsten Öffnen
    // automatisch die aktuelle Vorlage + Firmendaten erhält.
    await db
      .from("employee_contracts")
      .delete()
      .eq("user_id", data.userId)
      .is("signed_at", null);

    // Prüfen, ob die Firma jetzt vollständig ist → Mitarbeiter im Chat informieren
    if (profile.tenant_id && profile.team_leader_id) {
      const { data: t } = await db
        .from("tenants")
        .select("company_signature_url, company_register_number, company_register_court, company_address, company_ceo_name")
        .eq("id", profile.tenant_id)
        .maybeSingle();

      const readiness = evaluateContractReadiness({
        companySignatureUrl: t?.company_signature_url ?? null,
        companyRegisterNumber: t?.company_register_number ?? null,
        companyRegisterCourt: t?.company_register_court ?? null,
        companyAddress: t?.company_address ?? null,
        companyCeoName: t?.company_ceo_name ?? null,
      });

      if (readiness.state !== "signed") {
        await db.from("chat_messages").insert({
          sender_id: profile.team_leader_id,
          receiver_id: profile.user_id,
          message: "📋 Ihr Arbeitsvertrag ist jetzt bereit. Sie können ihn direkt im Portal prüfen und unterschreiben.",
          is_system: true,
        });
      }
    }

    return { ok: true };
  });