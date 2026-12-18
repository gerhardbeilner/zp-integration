import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/faq")({ beforeLoad: () => { throw redirect({ to: "/admin/settings", search: { section: "faq" } }); } });
