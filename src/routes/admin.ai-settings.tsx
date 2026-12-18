import { createFileRoute, redirect } from "@tanstack/react-router";

// Retired administration surface; stored records and delivery services remain intact.
export const Route = createFileRoute("/admin/ai-settings")({
  beforeLoad: () => { throw redirect({ to: "/admin" }); },
});
