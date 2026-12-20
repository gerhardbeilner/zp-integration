import { Outlet, useNavigate, useLocation } from "@/lib/router-compat";
import { useServerFn } from "@tanstack/react-start";
import { pollAnosimSms } from "@/lib/sms-poll.functions";
import { useAuth } from "@/contexts/AuthContext";
import { useTenant } from "@/contexts/TenantContext";
import { GuidedOnboarding, HeaderHelpButton } from "@/components/GuidedOnboarding";
import { OnboardingPopup } from "@/components/OnboardingPopup";
import {
  LayoutDashboard,
  Bell,
  ShieldCheck,
  FileSignature,
  CalendarDays,
  ClipboardList,
  UploadCloud,
  MessageSquare,
  Settings,
  LogOut,
} from "lucide-react";
import { NotificationBell } from "@/components/NotificationBell";
import FloatingChat from "@/components/FloatingChat";
import WhatsAppSupportButton from "@/components/WhatsAppSupportButton";
import { MissingPayrollDataBanner } from "@/components/MissingPayrollDataBanner";
import { OnboardingProgress } from "@/components/OnboardingProgress";
import { isProfileCompleteForContract } from "@/lib/onboarding-checks";
import { GlassSidebar, GlassMobileMenuButton, type GlassNavGroup } from "@/components/GlassSidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { EmployeeStatus } from "@/lib/status";
import { hasFullAccess } from "@/lib/employee-utils";
import { isLocalOrPreview } from "@/lib/domain-utils";
import { flowStepTitle, flowTarget, isReachableDuringFlow, visibleNavItems } from "@/lib/employee-nav";

const ALWAYS_ALLOWED_PATHS = ["/dashboard", "/complete-profile", "/verification", "/contract", "/onboarding", "/chat", "/personal-data", "/payroll-data", "/settings", "/documents", "/faq", "/notifications"];

// Mitbewerber-Navigation (1:1) – mit farbigen Icons
type NavItem = {
  title: string;
  url: string;
  icon: any;
  requiresActive: boolean;
  dot?: "orange" | "blue" | null;
};

function buildNavItems(opts: {
  kycPending: boolean;
  kycRejected: boolean;
  contractPending: boolean;
  smsVisible: boolean;
}): NavItem[] {
  const items: NavItem[] = [
    { title: "Übersicht", url: "/dashboard", icon: LayoutDashboard, requiresActive: false },
    { title: "Mitteilungen", url: "/notifications", icon: Bell, requiresActive: false },
  ];

  if (opts.kycPending || opts.kycRejected) {
    items.push({
      title: "Verifizierung",
      url: "/verification",
      icon: ShieldCheck,
      requiresActive: false,
      dot: "orange",
    });
  }

  if (opts.contractPending) {
    items.push({
      title: "Arbeitsvertrag",
      url: "/contract",
      icon: FileSignature,
      requiresActive: false,
      dot: "blue",
    });
  }

  items.push(
    { title: "Termin buchen", url: "/appointments", icon: CalendarDays, requiresActive: true },
    { title: "Aufträge", url: "/tasks", icon: ClipboardList, requiresActive: true },
  );

  if (opts.smsVisible) {
    items.push({ title: "SMS", url: "/sms", icon: MessageSquare, requiresActive: true });
  }

  items.push(
    { title: "Häufige Fragen", url: "/faq", icon: ClipboardList, requiresActive: false },
    { title: "Upload Center", url: "/documents", icon: UploadCloud, requiresActive: false },
    { title: "Einstellungen", url: "/settings", icon: Settings, requiresActive: false },
  );

  return items;
}

export default function EmployeeLayout() {
  const { user, loading, isAdmin, signOut } = useAuth();
  const { tenant } = useTenant();
  const navigate = useNavigate();
  const location = useLocation();
  const [employeeStatus, setEmployeeStatus] = useState<EmployeeStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [kycPending, setKycPending] = useState(false);
  const [kycRejected, setKycRejected] = useState(false);
  const [contractPending, setContractPending] = useState(false);
  const [profileComplete, setProfileComplete] = useState(true);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [kycOpen, setKycOpen] = useState(false);
  const [checkedPath, setCheckedPath] = useState<string | null>(null);
  const [smsVisible, setSmsVisible] = useState(false);
  const pollSmsNow = useServerFn(pollAnosimSms);

  useEffect(() => {
    if (!loading && !user) navigate("/login");
    if (!loading && user && isAdmin) navigate("/admin");
  }, [user, loading, isAdmin, navigate]);

  // Self-Heal: Wenn der Mitarbeiter auf einer echten Portal-Subdomain eingeloggt
  // ist und sein profile.tenant_id NICHT zum Domain-Tenant passt, automatisch
  // korrigieren. Behebt Altbestand, der vor dem Subdomain-Tenant-Fix
  // registriert wurde (z.B. dgi-tenant statt kadermarketing-tenant).
  useEffect(() => {
    if (!user || !tenant?.id) return;
    if (isLocalOrPreview()) return; // niemals auf Preview/Localhost umhängen
    (async () => {
      const { data: prof } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (prof && prof.tenant_id !== tenant.id) {
        await supabase
          .from("profiles")
          .update({ tenant_id: tenant.id })
          .eq("user_id", user.id);
      }
    })();
  }, [user, tenant?.id]);

  useEffect(() => {
    if (!user) return;
    const path = location.pathname;
    Promise.all([
      supabase
        .from("profiles")
        .select("status, contract_signed_at, onboarding_status, birth_date, street, zip_code, city, employment_type, employment_start_date")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("kyc_verifications").select("status").eq("user_id", user.id).maybeSingle(),
    ]).then(([profileRes, kycRes]) => {
      setEmployeeStatus((profileRes.data?.status as EmployeeStatus) ?? null);
      setContractPending(!profileRes.data?.contract_signed_at);
      setProfileComplete(
        Boolean(profileRes.data?.contract_signed_at) || isProfileCompleteForContract(profileRes.data as any),
      );
      setOnboardingDone(profileRes.data?.onboarding_status === "abgeschlossen");
      const kycStatus = kycRes.data?.status;
      setKycRejected(kycStatus === "abgelehnt");
      setKycOpen(!kycStatus || kycStatus === "nicht_gestartet" || kycStatus === "abgelehnt");
      setCheckedPath(path);
      setKycPending(!kycStatus || kycStatus === "nicht_gestartet" || kycStatus === "in_pruefung");
      setStatusLoading(false);
    });
  }, [user, location.pathname]);

  // SMS tab visibility: visible as soon as the employee has at least one
  // active sms_assignment (no task linkage required).
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const refresh = async () => {
      const { data: assigns } = await supabase
        .from("sms_assignments")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .limit(1);
      if (!cancelled) setSmsVisible((assigns?.length ?? 0) > 0);
    };
    refresh();
    const interval = setInterval(refresh, 30000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [user]);

  // Solange eine Nummer zugewiesen ist, alle 10 Sekunden neue SMS abholen –
  // der Code steht dann ohne Warten auf den Minuten-Abruf im Chat.
  useEffect(() => {
    if (!user || !smsVisible) return;
    let busy = false;
    const tick = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try { await pollSmsNow(); } catch { /* der Server-Abruf läuft unabhängig weiter */ } finally { busy = false; }
    };
    void tick();
    const interval = setInterval(tick, 10000);
    return () => clearInterval(interval);
  }, [user, smsVisible, pollSmsNow]);

  useEffect(() => {
    if (statusLoading || !employeeStatus) return;
    if (employeeStatus === "deaktiviert") navigate("/login");
  }, [employeeStatus, statusLoading, navigate]);

  useEffect(() => {
    if (statusLoading || !employeeStatus) return;
    if (hasFullAccess(employeeStatus)) return;
    // Pflicht-Ablauf offen: dort übernimmt die Ablauf-Weiterleitung (kein Ping-Pong).
    if (contractPending || kycOpen || !onboardingDone) return;
    const isAllowed = ALWAYS_ALLOWED_PATHS.some((p) => location.pathname.startsWith(p));
    if (!isAllowed) navigate("/dashboard");
  }, [location.pathname, employeeStatus, statusLoading, contractPending, kycOpen, onboardingDone, navigate]);

  // Pflicht-Ablauf nach der Registrierung: Vertrag -> Ausweis -> Einführung.
  // Jeder wird zum ersten offenen Schritt geleitet; der Chat bleibt erreichbar.
  useEffect(() => {
    if (statusLoading || !user) return;
    if (checkedPath !== location.pathname) return; // erst frischen Stand abwarten
    const target = flowTarget({ profileComplete, contractPending, kycOpen, onboardingDone, approved: hasFullAccess(employeeStatus) });
    if (!target) return;
    // Hilfe, Chat und „Passwort ändern“ bleiben auch im Pflicht-Ablauf erreichbar.
    if (isReachableDuringFlow(location.pathname, target)) return;
    navigate(target);
  }, [location.pathname, statusLoading, user, checkedPath, profileComplete, contractPending, kycOpen, onboardingDone, employeeStatus, navigate]);

  if (loading || statusLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-primary/20 animate-pulse" />
          <p className="text-sm text-muted-foreground">Laden…</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const isActive = hasFullAccess(employeeStatus);
  const target = flowTarget({ profileComplete, contractPending, kycOpen, onboardingDone, approved: hasFullAccess(employeeStatus) });
  const allItems = buildNavItems({ kycPending, kycRejected, contractPending, smsVisible });
  // Solange ein Pflicht-Schritt offen ist, führt das Menü dorthin; gezeigt wird nur, was sich öffnen lässt.
  if (target && !isActive && !allItems.some((i) => i.url === target)) {
    allItems.unshift({ title: flowStepTitle(target), url: target, icon: ClipboardList, requiresActive: false, dot: "blue" });
  }
  const items = visibleNavItems(allItems, { isActive, target });
  const groups: GlassNavGroup[] = [
    {
      items: items.map((i) => ({
        title: i.title,
        url: i.url,
        icon: i.icon,
        end: i.url === "/dashboard",
        dot: !!i.dot,
        tour: `nav-${i.url.replace("/", "")}`,
      })),
    },
  ];

  const brand = (
    <>
      {tenant?.logo_url ? (
        <img src={tenant.logo_url} alt="Logo" className="h-8 w-8 rounded-full object-contain bg-muted shrink-0" />
      ) : (
        <div className="h-8 w-8 rounded-full bg-primary text-primary-foreground grid place-items-center text-sm font-bold shrink-0">M</div>
      )}
      <span className="text-sm font-semibold truncate min-w-0">Mitarbeiter-Portal</span>
    </>
  );

  return (
    <div className="glass-shell min-h-dvh flex flex-col lg:pl-64 xl:pl-72">
      <GlassSidebar brand={brand} groups={groups} tour="sidebar" />
      <header className="portal-header sticky top-0 z-30 px-3 sm:px-6 pt-3">
        <div className="glass-panel rounded-xl min-h-16 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 sm:gap-3 px-2 sm:px-4">
          <div className="flex items-center min-w-0 gap-1 sm:gap-3">
            <GlassMobileMenuButton />
            <span className="text-xs sm:text-sm font-medium truncate min-w-0">Mitarbeiter-Portal</span>
          </div>
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <HeaderHelpButton />
            <div data-tour="notifications"><NotificationBell /></div>
            <ThemeToggle compact />
            <Button variant="ghost" size="icon" onClick={signOut} title="Abmelden" aria-label="Abmelden" className="h-11 w-11 rounded-full text-muted-foreground shrink-0">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>
      <MissingPayrollDataBanner />
      <OnboardingProgress
        profileComplete={profileComplete}
        contractSigned={!contractPending}
        kycSubmitted={!kycOpen}
        approved={isActive}
      />
      <main className="portal-content flex-1 min-w-0 pb-10">
        {!contractPending && !kycOpen && onboardingDone && <GuidedOnboarding />}
        {user?.user_metadata?.["must_change_password"] === true && location.pathname !== "/settings" && (
          <div className="mx-4 mt-4 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 text-sm text-foreground grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <span className="min-w-0">Bitte ändern Sie jetzt Ihr vorläufiges Passwort.</span>
            <button type="button" onClick={() => navigate("/settings")} className="shrink-0 font-semibold underline">Passwort ändern</button>
          </div>
        )}
        <Outlet />
      </main>
      <FloatingChat />
      <WhatsAppSupportButton />
    </div>
  );
}
