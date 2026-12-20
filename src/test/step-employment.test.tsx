import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import StepEmployment from "@/components/register/StepEmployment";

// Exercise the real date predicate and selection handler without Radix positioning in jsdom.
vi.mock("@/components/ui/popover", () => ({
  Popover: ({ children }: any) => <div>{children}</div>,
  PopoverTrigger: ({ children }: any) => <>{children}</>,
  PopoverContent: ({ children }: any) => <div>{children}</div>,
}));
vi.mock("@/components/ui/calendar", () => ({
  Calendar: ({ disabled, onSelect }: any) => <div>
    {[19, 20, 25].map((day) => <button key={day} disabled={disabled(new Date(2026, 11, day))}
      onClick={() => onSelect(new Date(2026, 11, day))}>{`Tag ${day}`}</button>)}
  </div>,
}));

function Employment({ initial }: { initial?: Date }) {
  const [date, setDate] = useState<Date | undefined>(initial);
  return <StepEmployment employmentType="minijob" setEmploymentType={() => {}} startDate={date}
    setStartDate={setDate} password="" setPassword={() => {}} hidePassword loading={false}
    onNext={() => {}} onBack={() => {}} />;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 20, 16));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("gewünschtes Startdatum", () => {
  it("wählt heute als Ab sofort vor und ermöglicht das Fortfahren", () => {
    render(<Employment />);
    expect(screen.getByRole("button", { name: /Ab sofort · 20. Dezember 2026/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrierung abschließen" })).toBeEnabled();
  });
  it("erlaubt heute und spätere Tage, aber keine Tage vor heute", () => {
    render(<Employment />);
    expect(screen.getByRole("button", { name: "Tag 19" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Tag 20" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Tag 25" }));
    expect(screen.getByRole("button", { name: "25. Dezember 2026" })).toBeInTheDocument();
  });
  it("behält ein bereits ausgewähltes Startdatum bei", () => {
    render(<Employment initial={new Date(2026, 11, 25)} />);
    expect(screen.getByRole("button", { name: "25. Dezember 2026" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ab sofort/ })).not.toBeInTheDocument();
  });
});