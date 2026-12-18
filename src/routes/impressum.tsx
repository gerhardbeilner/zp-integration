import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PortalLegalPage } from "@/components/PortalLegalPage";
import { portalLegalOptions } from "@/lib/portal-legal.functions";

export const Route = createFileRoute("/impressum")({
  validateSearch: (search: Record<string, unknown>): { t?: string } => {
    const id = z.string().uuid().safeParse(search["t"]);
    return id.success ? { t: id.data } : {};
  },
  loaderDeps: ({ search }) => ({ t: search.t ?? null }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(portalLegalOptions("", deps.t)),
  head: () => ({ meta: [
    { title: "Impressum | Mitarbeiter-Portal" },
    { name: "description", content: "Anbieterkennzeichnung und Kontaktinformationen Ihrer Firma im Mitarbeiterportal." },
    { property: "og:title", content: "Impressum | Mitarbeiter-Portal" },
    { property: "og:description", content: "Firmendaten, Vertretung und Kontakt des Portal-Anbieters." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <PortalLegalPage kind="imprint" tenantId={Route.useSearch().t ?? null} />,
});