import { createFileRoute, redirect } from "@tanstack/react-router";

// Alter Bewerbungsweg (Calendly / Interview / Fragen-Strecke) ist abgeschaltet.
// Pfad bleibt für alte Links erhalten und leitet weiter.
export const Route = createFileRoute("/interview/voice/$appId")({
  beforeLoad: () => {
    throw redirect({ to: "/login" });
  },
});
