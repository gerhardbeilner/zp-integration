import { describe, it, expect } from "vitest";
import { decideStartTask, activationLink } from "@/lib/start-task";

describe("Startauftrag beim Freischalten", () => {
  it("weist nichts zu, wenn die Firma keinen Startauftrag hat", () => {
    expect(decideStartTask(null, [])).toEqual({ action: "none", reason: "no_start_task" });
  });
  it("weist den Startauftrag zu, wenn er noch nicht zugewiesen ist", () => {
    expect(decideStartTask("t1", [{ id: "a1", task_template_id: "x" }])).toEqual({ action: "assign", templateId: "t1" });
  });
  it("weist bei erneutem Freischalten nicht doppelt zu", () => {
    expect(decideStartTask("t1", [{ id: "a1", task_template_id: "t1" }])).toEqual({ action: "reuse", assignmentId: "a1" });
  });
  it("verlinkt direkt auf den Auftrag", () => {
    expect(activationLink("https://portal.x.de", "a1")).toBe("https://portal.x.de/tasks/a1");
    expect(activationLink("https://portal.x.de", null)).toBe("https://portal.x.de/tasks");
  });
});
