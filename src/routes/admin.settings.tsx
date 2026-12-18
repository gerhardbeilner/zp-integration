import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { translateAuthError } from "@/lib/auth-errors";
import { Lock, Save, Bot, ArrowRight, Building2, History, Server, FileText, Globe } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminFaqPage } from "@/components/admin/OnboardingFaqSettings";
import { AiKeyCard } from "@/components/admin/AiKeyCard";
import { MailAccessCard } from "@/components/admin/MailAccessCard";
import { StandardContractsCard } from "@/components/admin/StandardContractsCard";

export const Route = createFileRoute("/admin/settings")({
  validateSearch: (s: Record<string, unknown>): { section?: string } => ({ ...(typeof s['section'] === 'string' ? { section: s['section'] } : {}) }),
  head: () => ({ meta: [
    { title: "Einstellungen – Admin-Portal" }, { name: "description", content: "Firmen, Standardverträge, Onboarding-FAQ, Aufträge und Konto verwalten." },
    { property: "og:title", content: "Einstellungen – Admin-Portal" }, { property: "og:description", content: "Alle wichtigen Einstellungen an einem Ort." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: AdminSettingsPage,
});

function AdminSettingsPage() {
  const { section } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { toast } = useToast();
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [saving, setSaving] = useState(false);
  const changePassword = async () => {
    if (newPw.length < 6 || newPw !== confirmPw) {
      toast({ title: "Passwort prüfen", description: newPw.length < 6 ? "Mindestens 6 Zeichen." : "Passwörter stimmen nicht überein.", variant: "destructive" }); return;
    }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPw });
    if (error) toast({ title: "Fehler", description: translateAuthError(error.message), variant: "destructive" });
    else { toast({ title: "Passwort geändert" }); setNewPw(""); setConfirmPw(""); }
    setSaving(false);
  };
  return <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
    <div><h1 className="text-2xl font-heading font-semibold">Einstellungen</h1><p className="text-sm text-muted-foreground mt-1">Firmen, Wissen für den Start und dein Konto.</p></div>
    <Tabs value={['firmen','vertraege','faq','auftraege','mail','ki','konto'].includes(section ?? '') ? section : 'firmen'} onValueChange={(value) => navigate({ to: '.', search: { section: value } })}>
      <TabsList className="flex flex-wrap h-auto gap-1"><TabsTrigger value="firmen">Firmen &amp; Domains</TabsTrigger><TabsTrigger value="vertraege">Verträge</TabsTrigger><TabsTrigger value="faq">Onboarding-FAQ</TabsTrigger><TabsTrigger value="auftraege">Aufträge &amp; Bots</TabsTrigger><TabsTrigger value="mail">E-Mail</TabsTrigger><TabsTrigger value="ki">KI</TabsTrigger><TabsTrigger value="konto">Konto</TabsTrigger></TabsList>
      <TabsContent value="firmen" className="mt-5 grid sm:grid-cols-2 gap-4">
        <Tile to="/admin/tenants" title="Firmen & Domains" desc="Firmendaten, Logo, Absender und Startauftrag" icon={Building2} />
        <Tile to="/admin/landing-generator" title="Landingpages & Webseiten" desc="Individuelle Firmenwebseiten auswählen, bearbeiten und veröffentlichen" icon={Globe} />
        <Tile to="/admin/infrastructure" title="Infrastruktur" desc="Server und bestehende Websites verwalten" icon={Server} />
      </TabsContent>
      <TabsContent value="vertraege" className="mt-5"><StandardContractsCard /></TabsContent>
      <TabsContent value="faq" className="mt-5"><AdminFaqPage /></TabsContent>
      <TabsContent value="auftraege" className="mt-5 grid sm:grid-cols-2 gap-4"><Tile to="/admin/tasks" title="Auftrags-Vorlagen" desc="Aufträge und Schritte pflegen" icon={FileText} /><Tile to="/admin/bots" title="Automatisierung / Bots" desc="Läufe und Admin-Übergaben verwalten" icon={Bot} /></TabsContent>
      <TabsContent value="mail" className="mt-5"><MailAccessCard /></TabsContent>
      <TabsContent value="ki" className="mt-5 space-y-4"><AiKeyCard /></TabsContent>
      <TabsContent value="konto" className="mt-5 space-y-4"><Tile to="/admin/activity" title="Protokoll" desc="Aktivitäten im Admin-Portal" icon={History} />
        <Card><CardHeader><CardTitle className="text-base flex items-center gap-2"><Lock className="h-4 w-4" />Passwort ändern</CardTitle></CardHeader><CardContent className="space-y-4 max-w-md">
          <div className="space-y-2"><Label htmlFor="new-password">Neues Passwort</Label><Input id="new-password" type="password" autoComplete="new-password" value={newPw} onChange={e => setNewPw(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="confirm-password">Passwort bestätigen</Label><Input id="confirm-password" type="password" autoComplete="new-password" value={confirmPw} onChange={e => setConfirmPw(e.target.value)} /></div>
          <Button onClick={changePassword} disabled={saving || !newPw} className="gap-2"><Save className="h-4 w-4" />{saving ? "Speichern…" : "Passwort ändern"}</Button>
        </CardContent></Card>
      </TabsContent>
    </Tabs>
  </div>;
}
function Tile({ to, title, desc, icon: Icon }: { to: string; title: string; desc: string; icon: typeof Lock }) {
  return <Link to={to}><Card className="h-full transition-colors hover:border-primary/40"><CardHeader><CardTitle className="text-base flex items-center gap-2"><Icon className="h-4 w-4" />{title}</CardTitle><CardDescription>{desc}</CardDescription></CardHeader><CardContent><span className="text-sm text-primary inline-flex items-center gap-2">Öffnen<ArrowRight className="h-4 w-4" /></span></CardContent></Card></Link>;
}
