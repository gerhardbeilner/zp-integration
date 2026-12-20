import { cn } from "@/lib/utils";

/** Was nach Vertrag und Ausweis passiert. Bewusst ohne Termin: Vorgespräche gibt es nicht mehr. */
export const REVIEW_NEXT_STEPS = [
  { title: "Wir prüfen deine Unterlagen", text: "In der Regel innerhalb von 24 Stunden, oft schneller." },
  { title: "Du bekommst Bescheid per E-Mail", text: "Sobald du freigeschaltet bist, schreiben wir dir." },
  { title: "Dein erster Auftrag wartet im Portal", text: "Einloggen, Auftrag öffnen, loslegen – mehr brauchst du nicht." },
] as const;

export function ReviewNextSteps({ className }: { className?: string }) {
  return (
    <ol className={cn("space-y-3 text-left", className)} aria-label="So geht es weiter">
      {REVIEW_NEXT_STEPS.map((s, i) => (
        <li key={s.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
            {i + 1}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-foreground">{s.title}</span>
            <span className="block text-sm text-muted-foreground">{s.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
