import { legalHref } from "@/lib/portal-legal";
import { useState } from "react";
import { ChevronDown, Lock, MessageCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useTenant } from "@/contexts/TenantContext";
import { useTeamLeader } from "@/hooks/use-team-leader";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export function OnboardingTrustBox({ focus = "both" }: { focus?: "contract" | "kyc" | "both" }) {
  const [open, setOpen] = useState(false);
  const { tenant } = useTenant();
  const { leader, tenantId } = useTeamLeader();

  return (
    <Card className="border-border/70 bg-muted/30">
      <CardContent className="py-3.5 px-4 space-y-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Lock className="h-4 w-4 text-primary shrink-0" />
            Warum wir das brauchen & Datenschutz
          </span>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>

        {open && (
          <div className="space-y-2 text-xs text-muted-foreground leading-relaxed pt-1 border-t border-border/60">
            {(focus === "contract" || focus === "both") && (
              <p>
                <strong className="text-foreground">Arbeitsvertrag:</strong> Ein Arbeitsverhältnis braucht schriftlich festgehaltene Bedingungen (Nachweisgesetz). Für Sie entstehen keinerlei Kosten.
              </p>
            )}
            {(focus === "kyc" || focus === "both") && (
              <p>
                <strong className="text-foreground">Ausweisprüfung:</strong> Wir brauchen Ihren Ausweis für die gesetzliche Identitätsprüfung und Ihre Lohnabrechnung. Die Dokumente sind nicht öffentlich zugänglich; berechtigte Personen prüfen sie für die Beschäftigung.
              </p>
            )}
            <p>
              <strong className="text-foreground">Datenschutz (DSGVO):</strong> Ihre Daten werden verschlüsselt übertragen und ausschließlich für das Arbeitsverhältnis genutzt. Berechtigte Personen von {tenant?.name ?? "Ihrem Arbeitgeber"} und beauftragte Dienstleister verarbeiten Ihre Daten im erforderlichen Umfang. Nach Ablauf der gesetzlichen Aufbewahrungsfristen werden die Daten gelöscht.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <a href={legalHref("datenschutz", tenantId || tenant?.id)} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
                Vollständige Datenschutzerklärung
              </a>
              <a href={legalHref("impressum", tenantId || tenant?.id)} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
                Impressum
              </a>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-border/60 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {leader.avatar_url ? (
              <img
                src={leader.avatar_url}
                alt={leader.name}
                className="h-9 w-9 rounded-full object-cover border border-border shrink-0"
              />
            ) : (
              <div className="h-9 w-9 rounded-full bg-primary/15 text-primary font-semibold grid place-items-center shrink-0">
                {(leader.name || "T").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-medium text-foreground truncate">
                {focus === "contract" ? "Fragen vor der Unterschrift?" : "Fragen zum Ablauf?"}
              </div>
              <div className="text-muted-foreground truncate">{leader.name} · Teamleitung</div>
            </div>
          </div>
          <Button asChild size="sm" variant="outline" className="h-8 px-3 text-xs shrink-0">
            <Link to={"/chat" as any}>
              <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
              Kurz im Chat fragen
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}