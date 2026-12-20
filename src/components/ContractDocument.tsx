import { cn } from "@/lib/utils";

/** Text bleibt Text: Formatierung ohne HTML-Ausführung oder Änderung des Vertragsinhalts. */
export function ContractDocument({ content, className }: { content: string; className?: string }) {
  const blocks = content.replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/);
  return (
    <article aria-label="Vertragstext" className={cn("space-y-5 text-sm leading-7 text-foreground break-words", className)}>
      {blocks.map((block, index) => {
        if (!block.trim()) return null;
        if (/^ARBEITSVERTRAG\b/i.test(block.trimStart())) {
          const [title, ...subtitle] = block.split("\n");
          return <header key={index} className="border-b border-border pb-5">
            <h2 className="text-xl font-heading font-semibold tracking-tight">{title}</h2>
            {subtitle.length > 0 && <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{subtitle.join("\n")}</p>}
          </header>;
        }
        // Auch ältere Texte ohne Leerzeile nach §-Überschriften werden lesbar angezeigt.
        const lines = block.split("\n");
        return <div key={index} className="space-y-2">
          {lines.map((line, lineIndex) => /^§\s*\d+/.test(line.trimStart())
            ? <h3 key={lineIndex} className="pt-3 text-base font-semibold leading-6">{line}</h3>
            : <p key={lineIndex} className="whitespace-pre-wrap">{line}</p>)}
        </div>;
      })}
    </article>
  );
}