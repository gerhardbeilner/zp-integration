import { describe, expect, it } from "vitest";
import { REVIEW_NEXT_STEPS } from "@/components/ReviewNextSteps";

describe("Hinweis nach Vertrag und Ausweis", () => {
  const text = REVIEW_NEXT_STEPS.map((s) => `${s.title} ${s.text}`).join(" ");

  it("verspricht keinen Termin, denn Vorgespräche gibt es nicht mehr", () => {
    expect(text).not.toMatch(/termin/i);
  });

  it("nennt Prüfung, Benachrichtigung und ersten Auftrag in dieser Reihenfolge", () => {
    expect(REVIEW_NEXT_STEPS).toHaveLength(3);
    expect(REVIEW_NEXT_STEPS[0].title).toMatch(/prüfen/i);
    expect(REVIEW_NEXT_STEPS[1].title).toMatch(/E-Mail/);
    expect(REVIEW_NEXT_STEPS[2].title).toMatch(/Auftrag/);
  });
});
