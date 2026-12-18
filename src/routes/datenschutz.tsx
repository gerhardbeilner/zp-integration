import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PortalLegalPage } from "@/components/PortalLegalPage";
import { portalLegalOptions } from "@/lib/portal-legal.functions";

export const Route = createFileRoute("/datenschutz")({
  validateSearch: (search: Record<string, unknown>): { t?: string } => {
    const id = z.string().uuid().safeParse(search["t"]);
    return id.success ? { t: id.data } : {};
  },
  loaderDeps: ({ search }) => ({ t: search.t ?? null }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(portalLegalOptions("", deps.t)),
  head: () => ({ meta: [
    { title: "Datenschutzerklärung | Mitarbeiter-Portal" },
    { name: "description", content: "Datenschutzinformationen zu Bewerbung, Mitarbeiterkonto, Verträgen und Kommunikation im Portal." },
    { property: "og:title", content: "Datenschutzerklärung | Mitarbeiter-Portal" },
    { property: "og:description", content: "Informationen zur Verarbeitung Ihrer Daten und Ihren Rechten im Mitarbeiterportal." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <PortalLegalPage kind="privacy" tenantId={Route.useSearch().t ?? null} />,
});