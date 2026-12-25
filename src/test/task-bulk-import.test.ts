import { describe, expect, it } from "vitest";
import { parseBulkTasks } from "@/lib/task-bulk-import";

const plain = `--- AUFTRAG START ---
Titel: Website testen
Beschreibung: Suche überprüfen.
Anleitung: 1. Website öffnen.
Vergütung: 15,00
Frage 1: Funktioniert die Suche?
--- AUFTRAG ENDE ---`;

describe("ChatGPT-Auftragsimport", () => {
  it("behält das Klartextformat und die Vergütung unverändert", () => {
    const result = parseBulkTasks(plain);
    expect(result.errors).toEqual([]);
    expect(result.tasks[0]).toMatchObject({ title: "Website testen", compensation: 15, questions: ["Funktioniert die Suche?"] });
  });
  it("erkennt escaped Trennlinien und harte Markdown-Zeilenumbrüche", () => {
    const escaped = plain.split("\n").map((line) => `${line.startsWith("---") ? "\\" : ""}${line}\\`).join("\r\n");
    expect(parseBulkTasks(escaped)).toEqual(parseBulkTasks(plain));
  });
  it("bereinigt verlinkte Titel und Bilder, erhält aber die Zieladresse", () => {
    const text = plain.replace("Titel: Website testen", "Titel: [Website testen](https://example.org/test)")
      .replace("Beschreibung: Suche überprüfen.", "Beschreibung: Suche überprüfen.&#x20;\n[image](https://example.org/icon.png)");
    const result = parseBulkTasks(text);
    expect(result.errors).toEqual([]);
    expect(result.tasks[0].title).toBe("Website testen");
    expect(result.tasks[0].description).toBe("Suche überprüfen.\n\nWebseite: https://example.org/test");
  });
  it("behält fehlende Pflichtfelder als Fehler bei", () => {
    expect(parseBulkTasks(plain.replace("Beschreibung: Suche überprüfen.", "")).errors).toContain("Auftrag 1: Beschreibung fehlt.");
  });
  it("importiert weiterhin höchstens 100 Aufträge", () => {
    expect(parseBulkTasks(Array(101).fill(plain).join("\n")).errors).toContain("101 Aufträge gefunden. Maximal 100 pro Import erlaubt.");
  });
});