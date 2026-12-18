import { createFileRoute, redirect } from "@tanstack/react-router";

// Retired administration surface; stored records and delivery services remain intact.
export const Route = createFileRoute("/admin/tasks/builder/$templateId")({
  beforeLoad: () => { throw redirect({ to: "/admin" }); },
});
