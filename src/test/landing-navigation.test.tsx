import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options, useSearch: () => ({}), useNavigate: () => vi.fn() }),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
  Outlet: () => null,
  useLocation: () => ({ pathname: "/admin/settings" }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "test-admin" }, isAdmin: true, loading: false, signOut: vi.fn() }) }));
vi.mock("@/hooks/use-admin-badges", () => ({ useAdminBadges: () => ({}) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/components/AdminCommandPalette", () => ({ AdminCommandPalette: () => null }));
vi.mock("@/components/admin/OnboardingFaqSettings", () => ({ AdminFaqPage: () => null }));
vi.mock("@/components/admin/AiKeyCard", () => ({ AiKeyCard: () => null }));

import AdminLayout from "@/components/AdminLayout";
import { Route } from "@/routes/admin.settings";

afterEach(cleanup);

describe("Landingpage-Zugang", () => {
  it("verlinkt den vorhandenen Generator in den Einstellungen", () => {
    const Settings = Route.options.component as ComponentType;
    render(<Settings />);
    expect(screen.getByRole("link", { name: /Landingpages & Webseiten/ })).toHaveAttribute("href", "/admin/landing-generator");
  });

  it("verlinkt den Generator in der Admin-Navigation", () => {
    render(<AdminLayout />);
    expect(screen.getByRole("link", { name: /^Landingpages$/ })).toHaveAttribute("href", "/admin/landing-generator");
  });
});