/** Startauftrag: entscheidet, ob beim Freischalten ein Auftrag zugewiesen wird und wohin die Nachricht verlinkt. */
export type StartTaskDecision =
  | { action: "none"; reason: "no_start_task" }
  | { action: "reuse"; assignmentId: string }
  | { action: "assign"; templateId: string };

export function decideStartTask(
  startTemplateId: string | null | undefined,
  existing: { id: string; task_template_id: string }[],
): StartTaskDecision {
  if (!startTemplateId) return { action: "none", reason: "no_start_task" };
  const hit = existing.find((a) => a.task_template_id === startTemplateId);
  if (hit) return { action: "reuse", assignmentId: hit.id };
  return { action: "assign", templateId: startTemplateId };
}

export function activationLink(base: string, assignmentId: string | null): string {
  return assignmentId ? `${base}/tasks/${assignmentId}` : `${base}/tasks`;
}
