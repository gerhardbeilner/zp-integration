import { useTenant } from "@/contexts/TenantContext";
import { legalHref } from "@/lib/portal-legal";

export function PortalLegalLinks({ tenantId }: { tenantId?: string | null }) {
  const { tenant } = useTenant();
  const id = tenantId || tenant?.id;
  return <nav aria-label="Rechtliche Informationen" className="flex flex-wrap justify-center gap-4 py-4 text-xs text-muted-foreground">
    <a href={legalHref("datenschutz", id)} target="_blank" rel="noreferrer" className="underline underline-offset-2">Datenschutzerklärung</a>
    <a href={legalHref("impressum", id)} target="_blank" rel="noreferrer" className="underline underline-offset-2">Impressum</a>
  </nav>;
}