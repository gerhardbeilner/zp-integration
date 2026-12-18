import { createFileRoute, redirect } from "@tanstack/react-router";

// Retired administration surface; stored records and delivery services remain intact.
export const Route = createFileRoute("/admin/automatische-mails")({
  beforeLoad: () => { throw redirect({ to: "/admin" }); },
});
