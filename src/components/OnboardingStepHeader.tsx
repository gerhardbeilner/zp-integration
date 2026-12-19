import { TeamLeaderCard } from "@/components/TeamLeaderCard";

const LABELS = ["Vertrag", "Ausweis", "Einführung"];

/** Kurze Kopfzeile der drei Pflichtschritte: der eigentliche Schritt soll auf dem Handy sofort sichtbar sein. */
export function OnboardingStepHeader({ step, reassurance }: { step: 1 | 2 | 3; reassurance?: string }) {
  return (
    <div className="space-y-1.5 text-center">
      <p className="text-xs font-medium text-foreground">
        Schritt {step} von 3 · {LABELS[step - 1]}
      </p>
      {reassurance && (
        <p className="text-xs text-muted-foreground max-w-xl mx-auto">{reassurance}</p>
      )}
    </div>
  );
}

/** Ansprechpartner für Rückfragen – steht unter dem Schritt, damit er ihn nicht nach unten schiebt. */
export function OnboardingStepHelp() {
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-1.5">Fragen? Schreiben Sie Ihrem Teamleiter.</p>
      <TeamLeaderCard />
    </div>
  );
}
