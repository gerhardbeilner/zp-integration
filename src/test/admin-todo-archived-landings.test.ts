import { describe, it, expect } from "vitest";
import { dropTenantsWithOnlyArchivedLandings } from "@/lib/admin-todo-filter";

describe("To-Dos bei archivierten Landing Pages", () => {
  const ids = new Set(["a", "b", "c"]);
  const landings = [
    { tenant_id: "a", archived_at: "2026-12-08" },
    { tenant_id: "b", archived_at: "2026-12-08" },
    { tenant_id: "b", archived_at: null },
  ];
  it("entfernt Firmen, deren Landings alle archiviert sind", () => {
    expect(dropTenantsWithOnlyArchivedLandings(ids, landings).has("a")).toBe(false);
  });
  it("behält Firmen mit mindestens einer aktiven Landing", () => {
    expect(dropTenantsWithOnlyArchivedLandings(ids, landings).has("b")).toBe(true);
  });
  it("behält Firmen ganz ohne Landing", () => {
    expect(dropTenantsWithOnlyArchivedLandings(ids, landings).has("c")).toBe(true);
  });
});
