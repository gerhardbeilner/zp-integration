import { createFileRoute } from "@tanstack/react-router";
import { OnboardingFAQ } from "@/components/OnboardingFAQ";

export const Route = createFileRoute("/_employee/faq")({
  head: () => ({
    meta: [
      { title: "Häufige Fragen – Mitarbeiter-Portal" },
      { name: "description", content: "Antworten auf die häufigsten Fragen zu Vertrag, Ausweis, Aufträgen und Auszahlung." },
      { property: "og:title", content: "Häufige Fragen – Mitarbeiter-Portal" },
      { property: "og:description", content: "Antworten auf die häufigsten Fragen rund um die Mitarbeit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FaqPage,
});

function FaqPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto space-y-4">
      <h1 className="text-2xl font-heading font-bold">Häufige Fragen</h1>
      <OnboardingFAQ />
    </div>
  );
}
