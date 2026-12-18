import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const { preview, start, batch, cancel } = vi.hoisted(() => ({ preview: vi.fn(), start: vi.fn(), batch: vi.fn(), cancel: vi.fn() }));
vi.mock("@/lib/mass-reminder.functions", () => ({ previewMassReminder: preview, startMassReminder: start, processMassReminderBatch: batch, cancelMassReminder: cancel }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
import { MassReminderDialog } from "@/components/admin/MassReminderDialog";

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  preview.mockResolvedValue({
    stageCounts: { ohne_vertrag: 12, ohne_ausweis: 7, bereit: 3, ohne_auftrag: 2 },
    summary: { matched: 12, recipients: 11, emails: 10, sms: 8, recentlyReminded: 1, unreachable: 0 },
    sample: [{ name: "Anna Beispiel", company: "Musterfirma", email: "anna@example.org", phone: "+491701234567", mail: true, sms: true, note: null }],
    firstVars: { vorname: "Anna", nachname: "Beispiel", firma: "Musterfirma", portal_link: "https://portal.muster.de/login", was_fehlt: "die Unterschrift unter dem Arbeitsvertrag" },
  });
});

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MassReminderDialog tenants={[{ id: "t1", name: "Musterfirma" }]} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: /Reminder-Zentrale/ }));
}

describe("Reminder-Zentrale: Sicherheits-Vorschau", () => {
  it("zeigt Empfänger, E-Mails und SMS und sendet erst nach Bestätigung", async () => {
    start.mockResolvedValue({ campaignId: "c1", total: 11 });
    batch.mockResolvedValueOnce({ processed: 10, mails: 9, sms: 7, failed: 0, skipped: 1, rateLimited: false, remaining: 1, status: "running" })
      .mockResolvedValueOnce({ processed: 1, mails: 1, sms: 1, failed: 0, skipped: 0, rateLimited: false, remaining: 0, status: "completed" });
    open();
    const send = await screen.findByRole("button", { name: "An 11 Empfänger senden" });
    expect(screen.getByText("Ich habe geprüft: 11 Empfänger, 10 E-Mails und 8 SMS gehen jetzt raus.")).toBeInTheDocument();
    expect(screen.getByText(/^Hallo Anna, Ihr Zugang bei Musterfirma/)).toBeInTheDocument();
    expect(send).toBeDisabled();
    expect(start).not.toHaveBeenCalled();
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[boxes.length - 1]!);
    expect(send).toBeEnabled();
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByText(/Versand abgeschlossen\./)).toBeInTheDocument());
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.calls[0]?.[0]).toEqual({ data: expect.objectContaining({ stage: "ohne_vertrag", confirmedRecipients: 11, channels: { mail: true, sms: true } }) });
    expect(batch).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/11 von 11 Empfängern verarbeitet/)).toBeInTheDocument();
  });

  it("ein anderer Filter verwirft die Bestätigung und lädt die passende Vorlage", async () => {
    open();
    await screen.findByRole("button", { name: "An 11 Empfänger senden" });
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[boxes.length - 1]!);
    fireEvent.click(screen.getByRole("button", { name: /Ohne Ausweis/ }));
    await waitFor(() => expect(preview).toHaveBeenLastCalledWith({ data: expect.objectContaining({ stage: "ohne_ausweis" }) }));
    const send = await screen.findByRole("button", { name: "An 11 Empfänger senden" });
    expect(send).toBeDisabled();
    expect((screen.getByLabelText("Betreff") as HTMLInputElement).value).toContain("Nur noch ein Schritt");
  });

  it("ein Tippfehler im Platzhalter sperrt den Versand", async () => {
    open();
    await screen.findByRole("button", { name: "An 11 Empfänger senden" });
    fireEvent.change(screen.getByLabelText("SMS-Text"), { target: { value: "Hallo {{vorrname}}" } });
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[boxes.length - 1]!);
    expect(screen.getByText("Unbekannte Platzhalter: {{vorrname}}")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "An 11 Empfänger senden" })).toBeDisabled();
  });
});
