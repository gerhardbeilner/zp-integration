import { describe, it, expect } from "vitest";
import { missedSlots, planAutoAssignments } from "@/lib/auto-assign";

const now = new Date("2026-12-01T12:00:00");
describe("Verpasste Zuweisungen nachholen", () => {
  it("nimmt nur vergangene Termine im Zeitraum, ohne Absagen", () => {
    const r = missedSlots([
      { id: "a", status: "gebucht", booking_date: "2026-11-30", booking_time: "10:00" },
      { id: "b", status: "gebucht", booking_date: "2026-11-01", booking_time: "10:00" },
      { id: "c", status: "gebucht", booking_date: "2026-12-02", booking_time: "10:00" },
      { id: "d", status: "cancelled", booking_date: "2026-11-30", booking_time: "10:00" },
    ], now, 7);
    expect(r.map((x) => x.id)).toEqual(["a"]);
  });
  it("weist bereits zugewiesene Termine nicht erneut zu", () => {
    const plan = planAutoAssignments(
      [{ id: "a", userId: "u", assignmentId: "x", dateStr: "2026-11-30", timeStr: "10:00" }],
      [], [{ id: "t", is_active: true, assignment_mode: "auto" } as any],
    );
    expect(plan).toHaveLength(0);
  });
});
