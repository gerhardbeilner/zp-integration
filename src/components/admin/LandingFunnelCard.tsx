import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getLandingFunnelStats } from "@/lib/quiz-and-auto-mails.functions";

const MODE_LABEL: Record<string, { name: string; step2: string }> = {
  email: { name: "E-Mail", step2: "Eingegangen" },
  calendly: { name: "Alt (Calendly)", step2: "Termin gebucht" },
  quiz: { name: "Alt (Fragen-Strecke)", step2: "Fragen fertig" },
};

export function LandingFunnelCard() {
  const load = useServerFn(getLandingFunnelStats);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    load()
      .then((r) => setRows(r?.rows ?? []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Quoten-Übersicht pro Landingpage</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-xs text-muted-foreground">Wird geladen …</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">Noch keine Landingpages vorhanden.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-3">Landingpage</th>
                  <th className="py-2 pr-3">Weg</th>
                  <th className="py-2 pr-3 text-right">Bewerbungen</th>
                  <th className="py-2 pr-3 text-right">Nächster Schritt</th>
                  <th className="py-2 pr-3 text-right">Registriert</th>
                  <th className="py-2 pr-3 text-right">Onboarding</th>
                  <th className="py-2 text-right">Freigegeben</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const meta = MODE_LABEL[r.booking_mode] ?? MODE_LABEL["email"]!;
                  return (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 font-medium">{r.domain || r.slug}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{meta.name}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{r.applications}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {r.step2} <span className="text-[10px] text-muted-foreground">({meta.step2})</span>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{r.registered}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{r.onboardingDone}</td>
                      <td className="py-2 text-right tabular-nums font-semibold">{r.approved}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}