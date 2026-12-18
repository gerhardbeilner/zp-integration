import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Save } from "lucide-react";
import { loadAiSettings, saveOpenAiKey } from "@/lib/ai-settings.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Der eine KI-Zugang des Portals: OpenAI. Der gespeicherte Schlüssel wird nie wieder angezeigt. */
export function AiKeyCard() {
  const qc = useQueryClient();
  const load = useServerFn(loadAiSettings);
  const save = useServerFn(saveOpenAiKey);
  const [key, setKey] = useState("");
  const settings = useQuery({ queryKey: ["ai-settings"], queryFn: () => load() });
  const mutation = useMutation({
    mutationFn: () => save({ data: { openai_api_key: key.trim() } }),
    onSuccess: () => { setKey(""); void qc.invalidateQueries({ queryKey: ["ai-settings"] }); toast.success("OpenAI-Schlüssel gespeichert"); },
    onError: (e) => toast.error(e.message),
  });
  const masked = settings.data?.openai_api_key_masked ?? null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><KeyRound className="h-4 w-4" />KI-Zugang (OpenAI)</CardTitle>
        <CardDescription>Alle KI-Vorschläge in Chat und Postfach laufen über diesen einen Zugang. Den Schlüssel erstellst du auf platform.openai.com unter „API keys“.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 max-w-md">
        {settings.isPending && <p role="status" className="text-sm text-muted-foreground">Lade…</p>}
        {settings.error && <p role="alert" className="text-sm text-destructive">Der Stand konnte nicht geladen werden.</p>}
        {settings.data && <p className="text-sm">{masked ? <>Hinterlegt: <span className="font-mono">{masked}</span></> : <span className="text-destructive">Noch kein Schlüssel hinterlegt – KI-Vorschläge sind aus.</span>}</p>}
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (key.trim()) mutation.mutate(); }}>
          <div className="space-y-2">
            <Label htmlFor="openai-key">{masked ? "Neuen Schlüssel eintragen" : "OpenAI-Schlüssel"}</Label>
            <Input id="openai-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-…" />
          </div>
          <Button type="submit" disabled={!key.trim() || mutation.isPending} className="gap-2"><Save className="h-4 w-4" />{mutation.isPending ? "Speichern…" : "Schlüssel speichern"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
