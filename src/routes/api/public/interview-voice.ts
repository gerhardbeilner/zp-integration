import { createFileRoute } from "@tanstack/react-router";

// Das KI-Bewerbungsgespräch ist abgeschaltet (es gibt keine Vorgespräche mehr; die Seiten unter
// /interview leiten bereits zum Login). Die Schnittstelle bleibt nur für alte Links bestehen und
// führt nichts mehr aus: keine KI-Aufrufe, keine Statusänderung, keine Einladung.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const Route = createFileRoute("/api/public/interview-voice")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async () =>
        new Response(JSON.stringify({ error: "Das Bewerbungsgespräch ist nicht mehr verfügbar. Bitte melden Sie sich im Mitarbeiter-Portal an.", gone: true }), {
          status: 410,
          headers: { "Content-Type": "application/json", ...CORS },
        }),
    },
  },
});
