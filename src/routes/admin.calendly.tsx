import { createFileRoute, redirect } from "@tanstack/react-router";

// Alter Bewerbungsweg (Calendly / Vermittlung) ist abgeschaltet; der Pfad leitet nur noch weiter.
export const Route = createFileRoute("/admin/calendly")({
  beforeLoad: () => {
    throw redirect({ to: "/admin" });
  },
});
