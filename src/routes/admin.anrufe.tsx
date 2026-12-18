import { createFileRoute, redirect } from "@tanstack/react-router";

// Retired administration surface; stored records and delivery services remain intact.
export const Route = createFileRoute("/admin/anrufe")({
  beforeLoad: () => { throw redirect({ to: "/admin" }); },
});
