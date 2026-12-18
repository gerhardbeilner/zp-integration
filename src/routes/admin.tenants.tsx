import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/tenants")({
  head: () => ({ meta: [
    { title: "Firmen & Domains | Mitarbeiter-Portal" },
    { name: "description", content: "Firmen und Domains verwalten und ohne Datenverlust archivieren." },
    { property: "og:title", content: "Firmen & Domains | Mitarbeiter-Portal" },
    { property: "og:description", content: "Verwaltung aktueller und archivierter Firmen." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: AdminTenantsPage,
});

import { visibleInArchive } from "@/lib/archive";
import { StartTaskSettings } from "@/components/admin/StartTaskSettings";
import { setPortalArchive } from "@/lib/archive.functions";
import { useState, useRef, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compression";
import { useAllTenants, type Tenant } from "@/hooks/use-tenant";
import { switchToNewPrimaryDomain } from "@/lib/tenant-domains.functions";
import { setLandingDnsRecord } from "@/lib/cloudflare.functions";
// IP des Portal-Servers (Frontend). DNS-A-Record für portal.<tenant-domain>
// wird beim Speichern eines Tenants automatisch in Cloudflare angelegt/aktualisiert.
import { portalServerIp } from "@/lib/portal-server-ip";
const PORTAL_SERVER_IP = portalServerIp();
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EmptyState } from "@/components/EmptyState";
import { useToast } from "@/hooks/use-toast";
import { Globe, Plus, Pencil, User, Mail, Loader2, CheckCircle2, PenTool, ArrowRightLeft, Archive, ArchiveRestore } from "lucide-react";
import { TableSkeleton, PageHeaderSkeleton } from "@/components/SkeletonLoaders";
import { SignatureGenerator } from "@/components/SignatureGenerator";
import { TenantReadinessBadge, TenantReadinessDialog, useTenantReadiness } from "@/components/admin/TenantReadinessPanel";


type TenantFormSection = "company" | "leader";

function TenantForm({ tenant, onSaved, focusSection }: { tenant?: Tenant; onSaved: () => void; focusSection?: TenantFormSection | null }) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!focusSection) return;
    formRef.current?.querySelector(`[data-tenant-section="${focusSection}"]`)?.scrollIntoView({ block: "start" });
  }, [focusSection]);
  // (SmtpHealthRow siehe unten – Health-Status je Tenant)
  const [privacyText, setPrivacyText] = useState(tenant?.privacy_html ?? "");
  const [imprintText, setImprintText] = useState(tenant?.imprint_text ?? "");
  const [name, setName] = useState(tenant?.name ?? "");
  const [domain, setDomain] = useState(tenant?.domain ?? "");
  const [primaryColor, setPrimaryColor] = useState(tenant?.primary_color ?? "#000000");
  const [heroTitle, setHeroTitle] = useState(tenant?.hero_title ?? "Werde Teil unseres Teams");
  const [heroSubtitle, setHeroSubtitle] = useState(tenant?.hero_subtitle ?? "");
  const [leaderName, setLeaderName] = useState(tenant?.team_leader_name ?? "Teamleiter");
  const [leaderTitle, setLeaderTitle] = useState(tenant?.team_leader_title ?? "Dein Ansprechpartner");
  const [leaderOnline, setLeaderOnline] = useState(tenant?.team_leader_online ?? true);
  const [leaderResponseTime, setLeaderResponseTime] = useState(tenant?.team_leader_response_time ?? "Antwortet in wenigen Minuten");
  const [leaderAvatarUrl, setLeaderAvatarUrl] = useState<string | null>(tenant?.team_leader_avatar_url ?? null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [whatsappNumber, setWhatsappNumber] = useState((tenant as any)?.whatsapp_number ?? "");
  const [companyAddress, setCompanyAddress] = useState(tenant?.company_address ?? "");
  const [companyContactPerson, setCompanyContactPerson] = useState(tenant?.company_contact_person ?? "");
  const [companySignerName, setCompanySignerName] = useState(tenant?.company_signer_name ?? "");
  const [companySignerTitle, setCompanySignerTitle] = useState(tenant?.company_signer_title ?? "");
  const [companyEmail, setCompanyEmail] = useState(tenant?.company_email ?? "");
  const [companyCity, setCompanyCity] = useState((tenant as any)?.company_city ?? "");
  const [companyCeoName, setCompanyCeoName] = useState((tenant as any)?.company_ceo_name ?? "");
  const [companyRegisterCourt, setCompanyRegisterCourt] = useState((tenant as any)?.company_register_court ?? "");
  const [companyRegisterNumber, setCompanyRegisterNumber] = useState((tenant as any)?.company_register_number ?? "");
  const [companyPhone, setCompanyPhone] = useState((tenant as any)?.company_phone ?? "");
  const [welcomeChatMessage, setWelcomeChatMessage] = useState((tenant as any)?.welcome_chat_message ?? "");
  const [contractAdditions, setContractAdditions] = useState(tenant?.contract_additions ?? "");
  const [allowedEmploymentTypes, setAllowedEmploymentTypes] = useState<string[]>(
    ((tenant as any)?.allowed_employment_types as string[] | undefined) ?? ["minijob", "teilzeit", "vollzeit"]
  );
  const [replyToEmail, setReplyToEmail] = useState((tenant as any)?.reply_to_email ?? "");
  const [welcomeSubject, setWelcomeSubject] = useState((tenant as any)?.welcome_email_subject ?? "Willkommen im Team!");
  const [welcomeBody, setWelcomeBody] = useState((tenant as any)?.welcome_email_body ?? "");
  const [emailSignature, setEmailSignature] = useState((tenant as any)?.email_signature ?? "");
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const setDnsFn = useServerFn(setLandingDnsRecord);
  const leaderInitials = (leaderName || "T").split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !domain.trim()) {
      toast({ title: "Fehler", description: "Name und Domain sind Pflichtfelder.", variant: "destructive" });
      return;
    }
    // Erlaubte Domains: Haupt-Domain + primary_domain
    const tenantDomain = domain.trim().toLowerCase();
    const primaryDom = ((tenant as any)?.primary_domain ?? "").toLowerCase().trim();
    const allowedDomains = [tenantDomain, primaryDom].filter(Boolean);
    const matchesAllowed = (emailDomain: string) =>
      allowedDomains.some((d) => emailDomain === d || emailDomain.endsWith("." + d));
    if (companyEmail.trim()) {
      const emailDomain = companyEmail.trim().split("@")[1]?.toLowerCase();
      if (emailDomain && !matchesAllowed(emailDomain)) {
        toast({ title: "Fehler", description: `Kontakt-E-Mail muss zur Domain der Firma passen.`, variant: "destructive" });
        return;
      }
    }
    setLoading(true);
    const payload = {
      privacy_html: privacyText.trim() || null,
      imprint_text: imprintText.trim() || null,
      name: name.trim(),
      domain: domain.trim().toLowerCase(),
      primary_color: primaryColor,
      hero_title: heroTitle.trim(),
      hero_subtitle: heroSubtitle.trim(),
      sender_email: null,
      sender_name: null,
      team_leader_name: leaderName.trim() || "Teamleiter",
      team_leader_title: leaderTitle.trim() || "Dein Ansprechpartner",
      team_leader_online: leaderOnline,
      team_leader_response_time: leaderResponseTime.trim() || "Antwortet in wenigen Minuten",
      team_leader_avatar_url: leaderAvatarUrl,
      whatsapp_number: whatsappNumber.trim() || null,
      company_address: companyAddress.trim() || null,
      company_contact_person: companyContactPerson.trim() || null,
      company_signer_name: companySignerName.trim() || null,
      company_signer_title: companySignerTitle.trim() || null,
      company_email: companyEmail.trim() || null,
      company_city: companyCity.trim() || null,
      company_ceo_name: companyCeoName.trim() || null,
      company_register_court: companyRegisterCourt.trim() || null,
      company_register_number: companyRegisterNumber.trim() || null,
      company_phone: companyPhone.trim() || null,
      welcome_chat_message: welcomeChatMessage.trim() || null,
      contract_additions: contractAdditions.trim() || null,
      allowed_employment_types:
        allowedEmploymentTypes.length > 0 ? allowedEmploymentTypes : ["minijob", "teilzeit", "vollzeit"],
      reply_to_email: replyToEmail.trim() || null,
      welcome_email_subject: welcomeSubject.trim() || "Willkommen im Team!",
      welcome_email_body: welcomeBody.trim() || null,
      email_signature: emailSignature.trim() || null,
    };

    const { error } = tenant
      ? await supabase.from("tenants").update(payload as any).eq("id", tenant.id)
      : await supabase.from("tenants").insert(payload as any);

    setLoading(false);
    if (error) {
      toast({ title: "Fehler", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: tenant ? "Domain aktualisiert" : "Domain hinzugefügt" });

    // portal.<domain> A-Record NUR für FASTTRACK-Landings anlegen.
    // Classic/Broker leiten nicht ins Portal → kein Subdomain nötig.
    const tenantIdForCheck = tenant?.id;
    let hasFastLanding = false;
    if (tenantIdForCheck) {
      const { data: fastRows } = await supabase
        .from("landing_pages")
        .select("id")
        .eq("tenant_id", tenantIdForCheck)
        .eq("flow_type", "fast")
        .limit(1);
      hasFastLanding = !!(fastRows && fastRows.length);
    }
    if (hasFastLanding) {
      const dnsHosts = [payload.domain].map((d) => `portal.${d}`);
      for (const portalHost of dnsHosts) {
        try {
          await setDnsFn({ data: { domain: portalHost, ip: PORTAL_SERVER_IP, proxied: true } });
          toast({ title: "DNS gesetzt", description: `${portalHost} → ${PORTAL_SERVER_IP}` });
        } catch (err: any) {
          toast({
            title: "DNS nicht automatisch gesetzt",
            description: `${portalHost}: ${err?.message ?? "Cloudflare-Zone fehlt? Erst Zonen syncen."} — manuell anlegen.`,
            variant: "destructive",
          });
        }
      }
    } else {
      toast({
        title: "portal.<domain> übersprungen",
        description: "Kein Fasttrack-Landing für diesen Tenant — DNS-Record wird nicht benötigt.",
      });
    }

    onSaved();
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
      <div className="space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Domain & Branding</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Firmenname" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Domain *</Label>
            <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="beispiel-firma.de" className="mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Primärfarbe</Label>
            <div className="flex items-center gap-2 mt-1">
              <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="h-9 w-12 rounded border cursor-pointer" />
              <Input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="flex-1" />
            </div>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Den E-Mail-Absender dieser Firma legst du unter <Link to="/admin/settings" search={{ section: "mail" }} className="text-primary underline">Einstellungen → E-Mail</Link> fest.</p>

      </div>

      <div data-tenant-section="company" className="space-y-3 border-t border-border pt-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Unternehmensdaten (für Verträge)</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Firmenadresse</Label>
            <Input value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} placeholder="Musterstr. 1, 10115 Berlin" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Kontakt-E-Mail</Label>
            <Input value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} placeholder="info@firma.de" className="mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Ansprechpartner</Label>
            <Input value={companyContactPerson} onChange={(e) => setCompanyContactPerson(e.target.value)} placeholder="Max Mustermann" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Unterzeichner</Label>
            <Input value={companySignerName} onChange={(e) => setCompanySignerName(e.target.value)} placeholder="Max Mustermann" className="mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Unterzeichner-Titel</Label>
            <Input value={companySignerTitle} onChange={(e) => setCompanySignerTitle(e.target.value)} placeholder="Geschäftsführer" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Stadt</Label>
            <Input value={companyCity} onChange={(e) => setCompanyCity(e.target.value)} placeholder="Berlin" className="mt-1" />
          </div>
        </div>
        <div>
          <Label className="text-xs">Geschäftsführer / CEO Name</Label>
          <Input value={companyCeoName} onChange={(e) => setCompanyCeoName(e.target.value)} placeholder="Max Mustermann" className="mt-1" />
        </div>
        <div>
          <Label className="text-xs">Vertragszusätze</Label>
          <Textarea value={contractAdditions} onChange={(e) => setContractAdditions(e.target.value)} placeholder="Zusätzliche Vertragsklauseln…" rows={3} className="mt-1" />
        </div>
        <div>
          <Label className="text-xs">Wählbare Vertragsarten (Registrierung)</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["minijob", "teilzeit", "vollzeit"] as const).map((v) => {
              const active = allowedEmploymentTypes.includes(v);
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() =>
                    setAllowedEmploymentTypes((prev) => {
                      const next = active ? prev.filter((p) => p !== v) : [...prev, v];
                      return next.length > 0 ? next : prev; // mindestens eine Art
                    })
                  }
                  className={
                    "px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors " +
                    (active
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40")
                  }
                >
                  {v === "minijob" ? "Minijob" : v === "teilzeit" ? "Teilzeit" : "Vollzeit"}
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">
            Nur die aktivierten Arten stehen Bewerbern dieses Mandanten bei der Registrierung zur Auswahl.
          </p>
        </div>
        {tenant && (
          <div className="space-y-2 pt-2">
            <Label className="text-xs flex items-center gap-1.5">
              <PenTool className="h-3.5 w-3.5" />
              Vertragsunterschrift
            </Label>
            <p className="text-[10px] text-muted-foreground">
              Generiere eine digitale Unterschrift für alle Verträge dieses Tenants. Wähle eine Schriftart aus.
            </p>
            <SignatureGenerator
              tenantId={tenant.id}
              currentUrl={(tenant as any)?.company_signature_url}
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="space-y-1">
            <Label className="text-xs">Registergericht</Label>
            <Input value={companyRegisterCourt} onChange={(e) => setCompanyRegisterCourt(e.target.value)} placeholder="z. B. Amtsgericht Berlin" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Handelsregister-Nr.</Label>
            <Input value={companyRegisterNumber} onChange={(e) => setCompanyRegisterNumber(e.target.value)} placeholder="z. B. HRB 123456" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Telefon (Impressum)</Label>
            <Input value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)} placeholder="z. B. +49 30 123456" />
          </div>
        </div>

        <div className="space-y-1 pt-2">
          <Label className="text-xs">Begrüßungsnachricht im Chat (Teamleiter)</Label>
          <Textarea
            rows={4}
            value={welcomeChatMessage}
            onChange={(e) => setWelcomeChatMessage(e.target.value)}
            placeholder="Leer lassen für die Standard-Begrüßung. Platzhalter: {vorname}, {firma}, {teamleiter}"
          />
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-xs font-semibold text-muted-foreground">Rechtstexte im Portal</p>
        <Label htmlFor="privacy-text">Eigene Datenschutzerklärung (optional)</Label>
        <Textarea id="privacy-text" rows={8} value={privacyText} onChange={(e) => setPrivacyText(e.target.value)} placeholder="Leer lassen für den Standardtext aus den Firmendaten." />
        <Label htmlFor="imprint-text">Eigenes Impressum (optional)</Label>
        <Textarea id="imprint-text" rows={6} value={imprintText} onChange={(e) => setImprintText(e.target.value)} placeholder="Leer lassen für das Impressum aus den Firmendaten." />
        <p className="text-xs text-muted-foreground">Bitte Rechtstexte und Firmendaten vor Verwendung prüfen lassen. Eigene Texte werden als Klartext gespeichert.</p>
      </div>
      <div data-tenant-section="leader" className="space-y-3 border-t border-border pt-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Teamleiter-Profil</p>
        <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/50 border border-border">
          <div className="relative">
            {leaderAvatarUrl ? (
              <img src={leaderAvatarUrl} alt="" className="h-11 w-11 rounded-full object-cover" />
            ) : (
              <div className="h-11 w-11 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center">
                <span className="text-xs font-bold text-primary">{leaderInitials}</span>
              </div>
            )}
            {leaderOnline && (
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-accent border-2 border-card" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground">{leaderName || "Teamleiter"}</p>
            <p className="text-xs text-muted-foreground">{leaderTitle || "Dein Ansprechpartner"}</p>
            <p className="text-[10px] text-accent">{leaderOnline ? "Online" : leaderResponseTime}</p>
          </div>
          <div className="flex flex-col gap-1">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.currentTarget.value = "";
                if (!file) return;
                if (file.size > 5 * 1024 * 1024) { toast({ title: "Datei zu groß", description: "Max. 5 MB.", variant: "destructive" }); return; }
                setUploadingAvatar(true);
                try {
                  const compressed = await compressImage(file, { maxDim: 512, quality: 0.9 });
                  const ext = compressed.name.split(".").pop() || "jpg";
                  const path = `${tenant?.id ?? "new"}/${Date.now()}.${ext}`;
                  const { error } = await supabase.storage.from("team-leader-avatars").upload(path, compressed, { cacheControl: "3600", upsert: true, contentType: compressed.type });
                  if (error) throw error;
                  const { data: pub } = supabase.storage.from("team-leader-avatars").getPublicUrl(path);
                  setLeaderAvatarUrl(pub.publicUrl);
                  toast({ title: "Bild hochgeladen", description: "Vergiss nicht zu speichern." });
                } catch (err: any) {
                  toast({ title: "Upload fehlgeschlagen", description: err.message, variant: "destructive" });
                } finally {
                  setUploadingAvatar(false);
                }
              }}
            />
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={uploadingAvatar} onClick={() => avatarInputRef.current?.click()}>
              {uploadingAvatar ? <Loader2 className="h-3 w-3 animate-spin" /> : <><User className="h-3 w-3 mr-1" /> Bild</>}
            </Button>
            {leaderAvatarUrl && (
              <Button type="button" variant="ghost" size="sm" className="h-6 text-[10px] text-destructive" onClick={() => setLeaderAvatarUrl(null)}>
                Entfernen
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Anzeigename</Label>
            <Input value={leaderName} onChange={(e) => setLeaderName(e.target.value)} placeholder="z.B. Simone Regen" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Titel / Rolle</Label>
            <Input value={leaderTitle} onChange={(e) => setLeaderTitle(e.target.value)} placeholder="Dein Ansprechpartner" className="mt-1" />
          </div>
        </div>
        <div>
          <Label className="text-xs">Antwortzeit-Text</Label>
          <Input value={leaderResponseTime} onChange={(e) => setLeaderResponseTime(e.target.value)} placeholder="Antwortet in wenigen Minuten" className="mt-1" />
        </div>
        <div className="flex items-center justify-between py-1">
          <div>
            <Label className="text-xs">Online-Status</Label>
            <p className="text-[10px] text-muted-foreground">Grüner Punkt für Mitarbeiter sichtbar</p>
          </div>
          <Switch checked={leaderOnline} onCheckedChange={setLeaderOnline} />
        </div>
        <div>
          <Label className="text-xs">WhatsApp-Nummer (Fallback)</Label>
          <Input value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="491234567890" className="mt-1" />
          <p className="text-[10px] text-muted-foreground mt-1">Wird angezeigt, wenn der Teamleiter offline ist</p>
        </div>
      </div>


      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Speichern…" : tenant ? "Aktualisieren" : "Hinzufügen"}
      </Button>
    </form>
  );
}

function AdminTenantsPage() {

  const { tenants: allTenants, loading, reload } = useAllTenants(true);
  const tenants = visibleInArchive(allTenants, false);
  const archiveFn = useServerFn(setPortalArchive);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [editTenant, setEditTenant] = useState<Tenant | undefined>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [focusSection, setFocusSection] = useState<TenantFormSection | null>(null);
  const { toast } = useToast();
  const setDnsFn = useServerFn(setLandingDnsRecord);
  const { data: readiness, loading: readinessLoading, reload: reloadReadiness } = useTenantReadiness();
  const [readinessTenantId, setReadinessTenantId] = useState<string | null>(null);

  const toggleActive = async (t: Tenant) => {
    await supabase.from("tenants").update({ is_active: !t.is_active }).eq("id", t.id);
    reload();
  };

  const resumeEmails = async (t: Tenant) => {
    const { error } = await supabase.from("tenants").update({
      emails_paused: false,
      emails_paused_at: null,
      emails_paused_reason: null,
      emails_paused_by: null,
    }).eq("id", t.id);
    if (error) {
      toast({ title: "Fehler", description: error.message, variant: "destructive" });
      return;
    }
    // Counter zurücksetzen
    await supabase.from("tenant_smtp_health" as any).upsert({
      tenant_id: t.id, consecutive_fails: 0, last_verify_ok: null, updated_at: new Date().toISOString(),
    });
    toast({ title: "Versand fortgesetzt", description: `Mail-Versand für ${t.name} ist wieder aktiv.` });
    reload();
  };

  const pauseEmails = async (t: Tenant) => {
    const reason = window.prompt(`Mail-Versand für "${t.name}" pausieren.\nGrund (optional):`, "Manuell pausiert");
    if (reason === null) return; // Abbruch
    const { error } = await supabase.from("tenants").update({
      emails_paused: true,
      emails_paused_at: new Date().toISOString(),
      emails_paused_reason: reason || "Manuell pausiert",
      emails_paused_by: "manual:admin",
    }).eq("id", t.id);
    if (error) {
      toast({ title: "Fehler", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Versand pausiert", description: `Für ${t.name} werden keine Mails mehr versendet.` });
    reload();
  };

  const archiveTenant = async (t: Tenant) => {
    const archived = !t.archived_at;
    if (!window.confirm(archived
      ? `„${t.name}“ archivieren? Die Firma und ihre Landingpages werden ausgeblendet und offline geschaltet. Alle Mitarbeiter, Bewerbungen, Vorlagen und Dokumente bleiben zugeordnet und erhalten.`
      : `„${t.name}“ wiederherstellen? Die Firma bleibt zunächst inaktiv. Landingpages können anschließend einzeln wiederhergestellt werden.`)) return;
    setArchiveBusy(true);
    try {
      await archiveFn({ data: { kind: "tenant", id: t.id, archived } });
      await reload();
      reloadReadiness();
      toast({ title: archived ? "Firma archiviert" : "Firma wiederhergestellt", description: "Alle Daten und Zuordnungen bleiben erhalten." });
    } catch (e) {
      toast({ title: "Archivierung nicht möglich", description: e instanceof Error ? e.message : "Bitte erneut versuchen.", variant: "destructive" });
    } finally { setArchiveBusy(false); }
  };

  if (loading) return <div className="p-5 space-y-4"><PageHeaderSkeleton /><TableSkeleton rows={3} cols={4} /></div>;

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-heading font-bold text-foreground">Firmen & Domains</h1>
          <p className="text-xs text-muted-foreground">{tenants.length} Firmen · Absender, Firmendaten und Startauftrag</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={(v) => { setDialogOpen(v); if (!v) { setEditTenant(undefined); setFocusSection(null); } }}>
          <DialogTrigger asChild>
            <Button size="sm" className="gap-1"><Plus className="h-3.5 w-3.5" /> Domain hinzufügen</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editTenant ? "Domain bearbeiten" : "Neue Domain"}</DialogTitle>
            </DialogHeader>
            <TenantForm key={editTenant?.id ?? "new"} tenant={editTenant} focusSection={focusSection} onSaved={() => { setDialogOpen(false); setEditTenant(undefined); setFocusSection(null); reload(); reloadReadiness(); }} />
          </DialogContent>
        </Dialog>
      </div>

      <StartTaskSettings />

      {tenants.length === 0 ? (
        <EmptyState icon={Globe} title="Keine Firmen" description="Füge deine erste Domain hinzu, um Landing Pages zu verwalten." actionLabel="Domain hinzufügen" onAction={() => setDialogOpen(true)} />
      ) : (
        <div className="grid gap-3">
          {tenants.map((t) => (
            <Card key={t.id}>
              <CardContent className="py-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: t.primary_color + "20" }}>
                    <span className="text-sm font-semibold" style={{ color: t.primary_color ?? undefined }}>{t.name.slice(0, 2).toUpperCase()}</span>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">{t.name}</p>
                    <p className="text-xs text-muted-foreground">{t.domain}</p>
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard.writeText(t.id); toast({ title: "Tenant-ID kopiert", description: t.id }); }}
                      className="mt-1 text-[10px] font-mono text-muted-foreground/80 hover:text-foreground underline decoration-dotted"
                      title="Klicken zum Kopieren"
                    >
                      UUID: {t.id}
                    </button>
                  </div>
                  <Badge variant={t.is_active ? "default" : "secondary"} className="text-[10px]">
                    {t.archived_at ? "Archiviert" : t.is_active ? "Aktiv" : "Inaktiv"}
                  </Badge>
                  <TenantReadinessBadge
                    readiness={readiness[t.id]}
                    loading={readinessLoading}
                    onOpen={() => setReadinessTenantId(t.id)}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
                    <div className="relative">
                      <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center">
                        <User className="h-3.5 w-3.5 text-primary" />
                      </div>
                      {t.team_leader_online && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-accent border border-card" />
                      )}
                    </div>
                    <span className="truncate max-w-[120px]">{t.team_leader_name}</span>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" disabled={!!t.archived_at} onClick={() => toggleActive(t)} className="text-xs">
                      {t.is_active ? "Deaktivieren" : "Aktivieren"}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditTenant(t); setDialogOpen(true); }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>

                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" disabled={archiveBusy} title={t.archived_at ? "Wiederherstellen" : "Archivieren (Daten behalten)"} aria-label={t.archived_at ? `${t.name} wiederherstellen` : `${t.name} archivieren`} onClick={() => archiveTenant(t)}>
                      {t.archived_at ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                    </Button>
                  </div>

                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <TenantReadinessDialog
        readiness={readinessTenantId ? readiness[readinessTenantId] : undefined}
        open={!!readinessTenantId}
        onOpenChange={(v) => { if (!v) setReadinessTenantId(null); }}
        onRefresh={reloadReadiness}
        onOpenTenant={(tenantId, section) => {
          const target = tenants.find((t) => t.id === tenantId);
          if (!target) return;
          setEditTenant(target);
          setFocusSection(section);
          setDialogOpen(true);
        }}
      />


    </div>

  );
}

