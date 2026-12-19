import { createFileRoute, useSearch } from "@tanstack/react-router";
import { ContactMarkerPicker, markerRowClass } from "@/components/admin/ContactMarkerPicker";
import { useContactMarkers } from "@/hooks/use-contact-markers";
import { useNavigate } from "@/lib/router-compat";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { useAdminData } from "@/contexts/AdminDataContext";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/EmptyState";
import { Users, Search, ExternalLink, Trash2, Archive, MessageCircle, Download, Mail } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { contactRowsToCsv, downloadCsv, splitName, dateStamp, slugifyLabel } from "@/lib/csv-export";

import { funnelStage, type FunnelStage } from "@/lib/applicant-funnel";
import { TableSkeleton, PageHeaderSkeleton } from "@/components/SkeletonLoaders";
import { StageTimeline, type Stage } from "@/components/StageTimeline";
import { deleteOrphanApplications, deleteApplication, bulkDeleteApplications } from "@/lib/admin-delete.functions";
import { archiveOldApplications, resetApplicants } from "@/lib/admin-maintenance.functions";
import { useServerFn } from "@tanstack/react-start";
import { MailStatusBadge } from "@/components/mail/MailStatusBadge";
import { getMailStatuses } from "@/lib/lead-mailing.functions";
import { portalEnteredAt } from "@/lib/applicant-funnel";
import { ComposeMailDialog } from "@/components/mail/ComposeMailDialog";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { usePagination } from "@/hooks/use-pagination";
import { PaginationBar } from "@/components/PaginationBar";
import { ApplicantImportDialog } from "@/components/admin/ApplicantImportDialog";
import { MassReminderDialog } from "@/components/admin/MassReminderDialog";

/**
 * Bewerbungen — nur applications (Funnel bis Registrierung).
 * Mitarbeiter (mit user_id + Profile) verschwinden hier und leben in /admin/mitarbeiter.
 */

type ProfileInfo = {
  onboarding: string | null;
  status: string | null;
  contractSigned: boolean;
} | null;

const FUNNEL_LABEL: Record<FunnelStage,string> = {kein_konto:"Portal-Konto fehlt",nicht_betreten:"Portal noch nicht betreten",onboarding_offen:"Onboarding offen",bereit:"Bereit zur Freischaltung",freigeschaltet:"Freigeschaltet",abgelehnt:"Abgelehnt"};

type Phase =
  | "termin_offen" | "termin_gebucht" | "abgesagt" | "no_show"
  | "interview_laeuft"
  | "auswertung_fehler"
  | "angenommen" | "abgelehnt"
  | "registriert" | "onboarding_komplett" | "mitarbeiter_aktiv";

const PHASES: { key: Phase | "alle"; label: string; emoji: string }[] = [
  { key: "alle", label: "Alle", emoji: "👥" },
  { key: "termin_offen", label: "Kein Termin", emoji: "📅" },
  { key: "termin_gebucht", label: "Termin gebucht", emoji: "⏰" },
  { key: "abgesagt", label: "Termin abgesagt", emoji: "🚫" },
  { key: "no_show", label: "Nicht erschienen", emoji: "⚠️" },
  { key: "interview_laeuft", label: "Interview läuft", emoji: "🎙" },
  { key: "auswertung_fehler", label: "Auswertung läuft", emoji: "⏳" },
  { key: "angenommen", label: "Zusage erteilt", emoji: "✅" },
  { key: "abgelehnt", label: "Abgelehnt", emoji: "❌" },
  { key: "registriert", label: "Registriert", emoji: "🧾" },
  { key: "onboarding_komplett", label: "Onboarding", emoji: "📝" },
  { key: "mitarbeiter_aktiv", label: "Aktiv", emoji: "🚀" },
];

const PHASE_COLOR: Record<Phase, string> = {
  termin_offen: "bg-muted text-muted-foreground",
  termin_gebucht: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  abgesagt: "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400",
  no_show: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
  interview_laeuft: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400",
  auswertung_fehler: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  angenommen: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  abgelehnt: "bg-slate-100 text-slate-700 dark:bg-slate-900/30 dark:text-slate-400",
  registriert: "bg-primary/10 text-primary",
  onboarding_komplett: "bg-primary/20 text-primary",
  mitarbeiter_aktiv: "bg-primary text-primary-foreground",
};

type PhaseResult = { phase: Phase; reason: string };

function computePhase(a: any, sched: Date | null, prof: ProfileInfo, bookingStatusRaw?: string | null): PhaseResult {
  const R = (phase: Phase, reason: string): PhaseResult => ({ phase, reason });
  if (prof) {
    if (prof.status === "angenommen") return R("mitarbeiter_aktiv", "Profil: status = angenommen");
    if (prof.status === "abgelehnt") return R("abgelehnt", "Profil: status = abgelehnt");
    if (prof.onboarding === "abgeschlossen") return R("onboarding_komplett", "Profil: Onboarding abgeschlossen");
    return R("registriert", "Profil vorhanden (registriert)");
  }
  // Echte Spalten der Bewerbung auswerten (es gibt kein Feld "phase"):
  // status = Entscheidung, booking_status = Termin-Zustand,
  // interview_recommendation = Empfehlung der Auswertung.
  const status = String(a.status ?? "");
  // No-Show/Absage kommen aus drei Quellen: Bewerbung (Calendly-Event),
  // bookings.status und interview_appointments.status (DB-Automatik).
  const bookingStatus = String(a.booking_status ?? "");
  const bookingRow = String(bookingStatusRaw ?? "");
  const isNoShow = bookingStatus === "no_show" || bookingRow === "no_show";
  const isCancelled = bookingStatus === "cancelled" || bookingRow === "cancelled" || bookingRow === "storniert";
  const rec = String(a.interview_recommendation ?? "");
  const interviewTouched = !!(a.interview_started_at || a.interview_completed_at)
    || bookingStatus === "completed" || bookingRow === "completed";

  // Wer nicht erschienen ist, hat das Interview nie geführt – also kann es dazu
  // weder eine Empfehlung noch eine Zusage geben. "Nicht erschienen" und
  // "Abgesagt" gewinnen daher immer, auch gegen status/interview_recommendation.
  if (isNoShow) return R("no_show", "Termin-Status = no_show (aus Buchung/Bewerbung)");
  if (isCancelled) return R("abgesagt", "Termin-Status = cancelled/storniert");

  // Sicherung, falls die DB-Automatik (Cron) nicht läuft: Termin liegt mehr als
  // 45 Minuten zurück, es wurde nie ein Interview begonnen und es gibt keine
  // Entscheidung → der Bewerber ist schlicht nicht erschienen.
  const decided = status === "abgelehnt" || status === "akzeptiert" || status === "angenommen"
    || rec === "reject" || rec === "invite";
  if (sched && !interviewTouched && !decided
      && Date.now() > sched.getTime() + 45 * 60 * 1000) {
    return R("no_show", "Automatik-Regel: Termin >45 Min vorbei, kein Interview, keine Entscheidung");
  }

  if (status === "abgelehnt") return R("abgelehnt", "Bewerbung: status = abgelehnt");
  if (rec === "reject") return R("abgelehnt", "Interview-Empfehlung = reject");
  if (status === "akzeptiert" || status === "angenommen" || rec === "invite") {
    return R("angenommen", `Zusage (status=${status || "—"}, empfehlung=${rec || "—"})`);
  }

  if (interviewTouched) return R("auswertung_fehler", "Interview begonnen/beendet, aber keine Auswertung");

  if (sched) {
    const now = Date.now();
    const start = sched.getTime();
    const end = start + 60 * 60 * 1000;
    if (now > end) return R("auswertung_fehler", "Terminfenster vorbei, kein Ergebnis");
    if (now > start) return R("interview_laeuft", "Termin läuft gerade");
    return R("termin_gebucht", "Termin in der Zukunft gebucht");
  }

  return R("termin_offen", "Kein Termin gebucht");
}



function phaseToStages(p: Phase): Stage[] {
  const s = (state: Stage["state"], label: string, key: string): Stage => ({ key, label, state });
  const interview: Stage["state"] =
    ["interview_laeuft", "auswertung_fehler", "angenommen", "registriert", "onboarding_komplett", "mitarbeiter_aktiv"].includes(p) ? "done" :
    p === "termin_gebucht" ? "current" :
    p === "no_show" ? "failed" : "todo";
  const zusage: Stage["state"] =
    ["registriert", "onboarding_komplett", "mitarbeiter_aktiv"].includes(p) ? "done" :
    p === "angenommen" ? "done" :
    p === "abgelehnt" ? "failed" :
    interview === "done" ? "current" : "todo";
  const portal: Stage["state"] =
    ["onboarding_komplett", "mitarbeiter_aktiv"].includes(p) ? "done" :
    p === "registriert" ? "current" :
    zusage === "done" ? "current" : "todo";
  return [
    s("done", "Bewerbung", "app"),
    s(interview, "Interview", "int"),
    s(zusage, "Zusage", "dec"),
    s(portal, "Portal", "port"),
  ];
}

const searchSchema = z.object({
  tab: z.enum([
    "alle", "kein_konto", "nicht_betreten", "onboarding_offen", "bereit", "freigeschaltet", "abgelehnt",
  ]).optional().catch("alle"),
});

export const Route = createFileRoute("/admin/bewerbungen")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Bewerber Übersicht | Admin" },
      { name: "description", content: "Verwalten Sie hier alle aktuellen Bewerbungen und den Status der Kandidaten." },
      { property: "og:title", content: "Bewerber Übersicht | Admin" },
      { property: "og:description", content: "Aktuelle Bewerbungen und den Status der Kandidaten verwalten." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminBewerbungenPage,
});

function AdminBewerbungenPage() {
  const markers = useContactMarkers();
  const { applications, profiles, kycList, allBookings, interviewAppointments, loadingApplications: loading, loadData } = useAdminData();
  const search = useSearch({ from: "/admin/bewerbungen" });
  const navigate = useNavigate();
  const tab = (search as any).tab ?? "alle";
  const [q, setQ] = useState("");
  const [mailAppId, setMailAppId] = useState<string | null>(null);
  const [cleanupDays, setCleanupDays] = useState(30);
  const [tenantFilter, setTenantFilter] = useState("");
  const [tenants, setTenants] = useState<Array<{ id: string; name: string }>>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [archiveDays, setArchiveDays] = useState(180);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archivePreview, setArchivePreview] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const runCleanup = useServerFn(deleteOrphanApplications);
  const runBulkDelete = useServerFn(bulkDeleteApplications);
  const runArchive = useServerFn(archiveOldApplications);
  const runResetApplicants = useServerFn(resetApplicants);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetConfirm, setResetConfirm] = useState("");

  useEffect(() => {
    supabase.from("tenants").select("id, name").is("archived_at", null).order("name").then(({ data }) => {
      setTenants((data ?? []) as Array<{ id: string; name: string }>);
    });
  }, []);

  const kycByUid = useMemo(() => {
    const m = new Map<string, string>();
    for (const k of (kycList ?? []) as any[]) if (k.user_id && !m.has(k.user_id)) m.set(k.user_id, String(k.status ?? ""));
    return m;
  }, [kycList]);

  const profileByKey = useMemo(() => {
    const byUid = new Map<string, any>();
    const byEmail = new Map<string, any>();
    const byApplicationId = new Map<string, any>();
    for (const p of profiles as any[]) {
      if (p.user_id) byUid.set(p.user_id, p);
      if (p.email) byEmail.set(String(p.email).toLowerCase().trim(), p);
      if (p.application_id) byApplicationId.set(p.application_id, p);
    }
    return { byUid, byEmail, byApplicationId };
  }, [profiles]);

  // Liefert Termin-Zeitpunkt UND Buchungsstatus – der No-Show wird von der
  // DB-Automatik an der Buchung gesetzt, nicht an der Bewerbung.
  const bookingByApp = useMemo(() => {
    const m = new Map<string, { date: Date | null; status: string | null }>();
    const put = (appId: string, d: Date | null, status: string | null) => {
      const prev = m.get(appId);
      // Neuester Termin gewinnt; ein bereits erkannter No-Show/Absage-Status
      // darf dabei nicht von einem älteren "scheduled" überschrieben werden.
      const isFinal = (st: string | null) => st === "no_show" || st === "cancelled" || st === "storniert";
      if (!prev) { m.set(appId, { date: d, status }); return; }
      if (isFinal(prev.status) && !isFinal(status)) return;
      if (!prev.date || (d && d.getTime() > prev.date.getTime()) || isFinal(status)) {
        m.set(appId, { date: d ?? prev.date, status: status ?? prev.status });
      }
    };
    for (const b of allBookings as any[]) {
      const appId = b.application_id || b.app_id;
      if (!appId) continue;
      const d = b.booking_date && b.booking_time
        ? new Date(`${b.booking_date}T${b.booking_time}`)
        : b.scheduled_at ? new Date(b.scheduled_at) : null;
      put(appId, d, b.status ? String(b.status) : null);
    }
    // interview_appointments: hier setzt die DB-Automatik 'no_show'/'completed'.
    for (const ia of (interviewAppointments ?? []) as any[]) {
      if (!ia.application_id) continue;
      put(ia.application_id, ia.starts_at ? new Date(ia.starts_at) : null, ia.status ? String(ia.status) : null);
    }
    return m;
  }, [allBookings, interviewAppointments]);


  const loadMailStatuses = useServerFn(getMailStatuses);
  const [mailById, setMailById] = useState<Record<string, any>>({});
  const appIdsKey = useMemo(() => (applications as any[]).map((a) => a.id).slice(0, 500).join(","), [applications]);
  useEffect(() => {
    if (!appIdsKey) return;
    loadMailStatuses({ data: { applicationIds: appIdsKey.split(","), profileIds: [] } })
      .then((r) => setMailById(r.latest)).catch(() => {});
  }, [appIdsKey, mailAppId]);

  const [landingById, setLandingById] = useState<Map<string, { slug: string; firmenname: string | null }>>(new Map());
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("landing_pages").select("id, slug, firmenname");
      if (cancelled || !data) return;
      const m = new Map<string, { slug: string; firmenname: string | null }>();
      for (const l of data as any[]) m.set(l.id, { slug: l.slug, firmenname: l.firmenname ?? null });
      setLandingById(m);
    })();
    return () => { cancelled = true; };
  }, []);

  const nameOf = (id: string | null | undefined): string | null => {
    if (!id) return null;
    const l = landingById.get(id);
    return l ? (l.firmenname || l.slug) : null;
  };
  const resolveSource = (a: any): { from: string | null; to: string | null } => {
    // "Von" = Vermittlungs-Landing (source), "An" = Fasttrack-Landing (target).
    // target_landing_id wird beim Submit aus landing_pages.linked_fasttrack_landing_id
    // eingefroren — bleibt korrekt, auch wenn die Zuordnung später umgehängt wird.
    const from = nameOf(a?.source_landing_id) ?? a?.source_slug ?? null;
    const to = nameOf(a?.target_landing_id);
    return { from, to };
  };


  const rows = useMemo(() => {
    return (applications as any[]).map((a) => {
      const email = String(a.email ?? "").toLowerCase().trim();
      const p = profileByKey.byApplicationId.get(a.id)
        || (a.user_id && profileByKey.byUid.get(a.user_id))
        || (email && profileByKey.byEmail.get(email))
        || null;
      const prof: ProfileInfo = p ? {
        onboarding: p.onboarding_status ?? null,
        status: p.status ?? null,
        contractSigned: !!p.contract_signed_at,
      } : null;
      const bk = bookingByApp.get(a.id) ?? null;
      const sched = bk?.date ?? (a.scheduled_at ? new Date(a.scheduled_at) : null);
      const { phase } = computePhase(a, sched, prof, bk?.status ?? null);
      const stage = funnelStage({
        hasProfile: !!p,
        profileStatus: p?.status ?? null,
        lastSeenAt: portalEnteredAt(p?.created_at, p?.last_seen_at),
        contractSigned: !!p?.contract_signed_at,
        kycStatus: (p?.user_id && kycByUid.get(p.user_id)) || null,
        applicationRejected: a.status === "abgelehnt",
      });

      return {
        id: a.id,
        name: a.full_name || `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim() || email || "—",
        email: a.email || "—",
        phone: a.phone || "—",
        // Nur für den CSV-Kontaktexport — beeinflusst Liste/Filter nicht.
        firstName: a.first_name ?? null,
        lastName: a.last_name ?? null,
        street: a.address ?? null,
        zip: a.postal_code ?? null,
        city: a.city ?? null,
        phase,
        stage,
        tenantId: a.tenant_id ?? null,
        archived: a.is_archived === true,
        lastActivity: a.created_at,
        source: resolveSource(a),
        createdAt: a.created_at,
        hasProfile: !!prof,
        hasLegacyHistory: Boolean(a.scheduled_at || a.interview_started_at || a.interview_completed_at || a.interview_recommendation || bk),
        lastSeenAt: portalEnteredAt(p?.created_at, p?.last_seen_at),
        contractSigned: !!p?.contract_signed_at,
        idSubmitted: Boolean(p?.user_id && kycByUid.get(p.user_id) && !["nicht_gestartet","abgelehnt"].includes(kycByUid.get(p.user_id)!)),
      };

    }).sort((a, b) => (b.lastActivity || "").localeCompare(a.lastActivity || ""));
  }, [applications, bookingByApp, landingById, profileByKey, kycByUid]);

  // Chips folgen dem echten Weg des Bewerbers — so ist sofort sichtbar,
  // an welcher Stelle Leute verloren gehen.
  // Neuer Weg: Reiter nur aus erfassten Ereignissen (Login, Vertrag, Ausweis, Freischaltung).
  // Alte Termin-/Interview-Stände bleiben als Phase in der Zeile sichtbar (Historie).
  const GROUPS: { key: string; label: string; emoji: string }[] = [
    { key: "alle",             label: "Alle",                       emoji: "👥" },
    { key: "kein_konto",       label: "Noch kein Konto",            emoji: "📥" },
    { key: "nicht_betreten",   label: "Portal noch nicht betreten", emoji: "🚪" },
    { key: "onboarding_offen", label: "Onboarding offen",           emoji: "📝" },
    { key: "bereit",           label: "Bereit zur Freischaltung",   emoji: "🟡" },
    { key: "freigeschaltet",   label: "Freigeschaltet",             emoji: "🚀" },
    { key: "abgelehnt",        label: "Abgelehnt",                  emoji: "❌" },
  ];
  const matchesGroup = (r: { stage: FunnelStage }, key: string): boolean => key === "alle" || r.stage === key;

  // Grundmenge: Mandanten-Auswahl und Archiv-Schalter gelten für Chips UND Liste,
  // damit Zähler und Tabelle nie auseinanderlaufen.
  const scoped = useMemo(
    () => rows.filter(r => (showArchived ? r.archived : !r.archived) && (!tenantFilter || r.tenantId === tenantFilter)),
    [rows, showArchived, tenantFilter],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = { alle: scoped.length };
    for (const g of GROUPS) if (g.key !== "alle") c[g.key] = 0;
    for (const r of scoped) {
      for (const g of GROUPS) {
        if (g.key === "alle") continue;
        if (matchesGroup(r, g.key)) c[g.key] = (c[g.key] || 0) + 1;
      }
    }
    return c;
  }, [scoped]);

  // Eine einzige Filterfunktion für Liste UND Export — nur die Statusgruppe
  // wird beim Export durch die Auswahl im Menü ersetzt.
  const filterByGroup = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return (groupKey: string) => scoped.filter(r => {
      if (!matchesGroup(r, groupKey)) return false;
      if (!ql) return true;
      return (
        r.name?.toLowerCase().includes(ql) ||
        r.email?.toLowerCase().includes(ql) ||
        r.phone?.toLowerCase().includes(ql) ||
        (r.source?.from ?? "").toLowerCase().includes(ql) ||
        (r.source?.to ?? "").toLowerCase().includes(ql)
      );
    });
  }, [scoped, q]);

  const filtered = useMemo(() => filterByGroup(tab), [filterByGroup, tab]);
  const pagination = usePagination(filtered, 50);

  function exportCsv(groupKey: string, label: string) {
    const rowsToExport = filterByGroup(groupKey);
    if (rowsToExport.length === 0) {
      toast.error("Keine Datensätze zum Exportieren vorhanden.");
      return;
    }
    const tenantNameById = new Map(tenants.map(t => [t.id, t.name]));
    const csv = contactRowsToCsv(rowsToExport.map(r => {
      const split = splitName(r.name);
      return {
        firstName: r.firstName || split.firstName,
        lastName: r.lastName || split.lastName,
        email: r.email,
        phone: r.phone,
        street: r.street,
        zip: r.zip,
        city: r.city,
        country: "",
        tenant: (r.tenantId && tenantNameById.get(r.tenantId)) || "",
      };
    }));
    downloadCsv(`bewerber-${slugifyLabel(label)}-${dateStamp()}.csv`, csv);
  }


  const orphanCandidates = useMemo(() => {
    const cutoff = Date.now() - cleanupDays * 86_400_000;
    return rows.filter(r => !r.hasProfile && new Date(r.createdAt).getTime() < cutoff).length;
  }, [rows, cleanupDays]);

  async function doCleanup() {
    setBusy(true);
    try {
      const res: any = await runCleanup({ data: { older_than_days: cleanupDays, dry_run: false } });
      toast.success(`${res.deleted} Bewerbungen gelöscht.`);
      await loadData();
    } catch (e: any) {
      toast.error(e?.message ?? "Cleanup fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function doArchive() {
    setArchiveBusy(true);
    try {
      const res: any = await runArchive({ data: { older_than_days: archiveDays, dry_run: false } });
      toast.success(`${res.archived} Bewerbungen archiviert.`);
      setArchivePreview(null);
      await loadData();
    } catch (e: any) {
      toast.error(e?.message ?? "Archivieren fehlgeschlagen");
    } finally {
      setArchiveBusy(false);
    }
  }

  /** Trockenlauf: zeigt vor dem Archivieren, wie viele Datensätze betroffen wären. */
  async function previewArchive() {
    setArchiveBusy(true);
    try {
      const res: any = await runArchive({ data: { older_than_days: archiveDays, dry_run: true } });
      setArchivePreview(res.candidates ?? 0);
    } catch (e: any) {
      toast.error(e?.message ?? "Vorschau fehlgeschlagen");
    } finally {
      setArchiveBusy(false);
    }
  }

  /** Löscht alle Bewerber-Daten. Mitarbeiter-Konten bleiben bestehen. */
  async function doResetApplicants() {
    setResetBusy(true);
    try {
      const res: any = await runResetApplicants({ data: { confirm: "BEWERBER LOESCHEN", dry_run: false } });
      toast.success(`${res.deleted} Bewerbungen gelöscht. Mitarbeiter unverändert.`);
      setResetConfirm("");
      await loadData();
    } catch (e: any) {
      toast.error(e?.message ?? "Zurücksetzen fehlgeschlagen");
    } finally {
      setResetBusy(false);
    }
  }

  async function doBulkDelete() {
    setBulkBusy(true);
    try {
      const ids = Array.from(selected);
      const res: any = await runBulkDelete({ data: { ids } });
      toast.success(`${res.deleted} Bewerbungen gelöscht${res.failures?.length ? ` (${res.failures.length} Fehler)` : ""}.`);
      setSelected(new Set());
      setBulkOpen(false);
      await loadData();
    } catch (e: any) {
      toast.error(e?.message ?? "Bulk-Löschen fehlgeschlagen");
    } finally {
      setBulkBusy(false);
    }
  }

  const allVisibleSelected = filtered.length > 0 && filtered.every(r => selected.has(r.id));
  const toggleAllVisible = () => {
    const next = new Set(selected);
    if (allVisibleSelected) filtered.forEach(r => next.delete(r.id));
    else filtered.forEach(r => next.add(r.id));
    setSelected(next);
  };
  const toggleOne = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  if (loading) return (
    <div className="p-6 space-y-4"><PageHeaderSkeleton /><TableSkeleton /></div>
  );

  return (
    <div className="p-6 lg:p-8 space-y-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <div className="h-10 w-10 sm:h-12 sm:w-12 shrink-0 rounded-2xl bg-primary/10 grid place-items-center">
            <Users className="h-6 w-6 text-primary" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-heading font-bold">Bewerbungen</h1>
            <p className="text-sm text-muted-foreground">
              Bewerbung → Portalzugang → Vertrag und Ausweis → manuelle Freischaltung.
            </p>
          </div>
        </div>
        <MassReminderDialog tenants={tenants} />
        <ApplicantImportDialog tenants={tenants} onImported={loadData} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5 shrink-0 h-11" aria-label="CSV exportieren" title="CSV exportieren">
              <Download className="h-4 w-4" /><span className="hidden sm:inline">CSV exportieren</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Status auswählen</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {GROUPS.map(g => (
              <DropdownMenuItem key={g.key} onSelect={() => exportCsv(g.key, g.label)}>
                <span className="mr-2">{g.emoji}</span>{g.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>


      <div className="flex flex-wrap gap-1.5">
        {GROUPS.map(p => {
          const active = tab === p.key;
          const cnt = counts[p.key] ?? 0;
          return (
            <button
              key={p.key}
              onClick={() => navigate(`/admin/bewerbungen?tab=${p.key}`)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                active ? "bg-primary text-primary-foreground" : "bg-muted/60 text-foreground hover:bg-muted"
              }`}
            >
              <span>{p.emoji}</span><span>{p.label}</span>
              <span className={`ml-1 tabular-nums ${active ? "opacity-90" : "text-muted-foreground"}`}>{cnt}</span>
            </button>
          );
        })}
      </div>


      {selected.size > 0 && (
        <div className="sticky top-24 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-2 shadow-sm">
          <div className="text-sm">
            <b>{selected.size}</b> Bewerbung{selected.size === 1 ? "" : "en"} ausgewählt
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Auswahl aufheben</Button>
            <AlertDialog open={bulkOpen} onOpenChange={setBulkOpen}>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="destructive" className="gap-1.5">
                  <Trash2 className="h-4 w-4" /> {selected.size} löschen
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{selected.size} Bewerbungen löschen?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Endgültige Löschung. Verknüpfte Mitarbeiter-Konten bleiben bestehen und müssen separat gelöscht werden.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={bulkBusy}>Abbrechen</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={bulkBusy}
                    onClick={(e) => { e.preventDefault(); doBulkDelete(); }}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {bulkBusy ? "Läuft…" : "Endgültig löschen"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      )}

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={Users} title="Keine Bewerbungen" description="Für diesen Filter sind aktuell keine Einträge vorhanden." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/30 border-b">
                  <tr>
                    <th className="w-10 px-3 py-2.5">
                      <Checkbox checked={allVisibleSelected} onCheckedChange={toggleAllVisible} aria-label="Alle auswählen" />
                    </th>
                    <th className="text-left px-4 py-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Name</th>
                    <th className="text-left px-4 py-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Rufnummer</th>
                    <th className="text-left px-4 py-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">E-Mail</th>
                    <th className="text-left px-4 py-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Firma / Herkunft</th>
                    <th className="text-left px-4 py-3 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Fortschritt</th>
                    <th className="text-left px-4 py-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Eingegangen</th>
                    <th className="px-4 py-2.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pagination.paged.map(r => {
                    const meta = PHASES.find(x => x.key === r.phase);
                    return (
                      <tr key={r.id} className={`hover:bg-muted/20 ${markerRowClass(markers.forApp(r.id))} ${selected.has(r.id) ? "bg-primary/5" : ""}`}>
                        <td className="px-3 py-3">
                          <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleOne(r.id)} aria-label="Auswählen" />
                        </td>
                        <td className="px-4 py-3 font-medium">
                          <div className="flex items-center gap-2">{r.name}<ContactMarkerPicker appId={r.id} /><MailStatusBadge msg={mailById[r.id]} /></div>
                          <div className="text-[10px] text-muted-foreground font-normal mt-0.5 flex flex-wrap items-center gap-1">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{FUNNEL_LABEL[r.stage]}</span>
                            {r.hasLegacyHistory && <span className="text-muted-foreground">Historie: {meta?.label}</span>}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-muted-foreground tabular-nums">{r.phone}</td>
                        <td className="px-4 py-3 text-muted-foreground">{r.email}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {r.source?.from || r.source?.to ? (
                            <div className="flex flex-col gap-0.5">
                              <span>{r.source.from ?? "—"}</span>
                              {r.source.to && (
                                <span className="text-[10px] opacity-70">→ {r.source.to}</span>
                              )}
                            </div>
                          ) : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <StageTimeline stages={[
                            {key:'account',label:'Konto',state:r.hasProfile?'done':'current'},
                            {key:'portal',label:'Portal betreten',state:r.lastSeenAt?'done':r.hasProfile?'current':'todo'},
                            {key:'contract',label:'Vertrag',state:r.contractSigned?'done':r.lastSeenAt?'current':'todo'},
                            {key:'id',label:'Ausweis',state:r.idSubmitted?'done':r.lastSeenAt?'current':'todo'},
                            {key:'active',label:'Freigeschaltet',state:r.stage==='freigeschaltet'?'done':r.stage==='bereit'?'current':r.stage==='abgelehnt'?'failed':'todo'},
                          ]} />
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
                          {r.createdAt ? new Date(r.createdAt).toLocaleDateString("de-DE") : "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {r.email && (
                              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="E-Mail senden" title="E-Mail senden" onClick={() => setMailAppId(r.id)}>
                                <Mail className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button variant="ghost" size="sm" onClick={() => navigate(`/admin/personen/${r.id}`)} className="h-7 gap-1.5 text-xs">
                              Öffnen <ExternalLink className="h-3 w-3" />
                            </Button>
                            <DeleteAppButton appId={r.id} name={r.name} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <ComposeMailDialog open={!!mailAppId} onOpenChange={(v) => { if (!v) setMailAppId(null); }} applicationId={mailAppId ?? undefined} />
            </div>
            <div className="border-t px-3 py-2">
              <PaginationBar {...pagination} />
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function DeleteAppButton({ appId, name }: { appId: string; name: string }) {
  return <DeleteAppButtonInner appId={appId} name={name} />;
}

function DeleteAppButtonInner({ appId, name }: { appId: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const { loadData } = useAdminData();
  const runDelete = useServerFn(deleteApplication);
  async function doDelete() {
    setBusy(true);
    try {
      await runDelete({ data: { application_id: appId, confirm: "BEWERBUNG LÖSCHEN" } });
      toast.success("Bewerbung gelöscht");
      setOpen(false);
      await loadData();
    } catch (e: any) {
      toast.error(e?.message ?? "Löschen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!busy) setOpen(o); }}>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
          title="Bewerbung löschen"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Bewerbung löschen?</AlertDialogTitle>
          <AlertDialogDescription>
            Die Bewerbung von <b>{name}</b> wird endgültig entfernt. Diese Aktion ist nicht rückgängig zu machen.
            Ein bereits verknüpftes Mitarbeiter-Konto bleibt bestehen und muss separat in „Mitarbeiter" gelöscht werden.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => { e.preventDefault(); doDelete(); }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {busy ? "Läuft…" : "Endgültig löschen"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
