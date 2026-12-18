import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("@/lib/applicant-import.functions", () => ({ importApplicantLead: run }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
import { ApplicantImportDialog } from "@/components/admin/ApplicantImportDialog";
const tenantId = "00000000-0000-4000-8000-000000000001";
afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); });
function openDialog() {
  const refresh = vi.fn().mockResolvedValue(undefined);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ApplicantImportDialog tenants={[{ id: tenantId, name: "Musterfirma" }]} onImported={refresh} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: /^Leads importieren$/ }));
  fireEvent.change(screen.getByLabelText("Oder Kontakte als Text einfügen"), { target: { value: "Vorname;Nachname;E-Mail;Telefon\nAnna;Muster;anna@example.org;01701234567" } });
  return { refresh };
}
describe("Import-Bestätigung", () => {
  it("sendet erst nach Firmenwahl und ausdrücklicher Kontaktbestätigung", async () => {
    run.mockResolvedValue({ email: "anna@example.org", status: "created", mail: "sent", sms: "sent" });
    const { refresh } = openDialog();
    const button = screen.getByRole("button", { name: /1 Kontakte für .* importieren & Zugang senden/ });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Firma", { exact: true }), { target: { value: tenantId } });
    expect(button).toBeDisabled(); expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(button).toBeEnabled(); fireEvent.click(button);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(run.mock.calls[0]?.[0]).toEqual({ data: expect.objectContaining({ tenantId, consentConfirmed: true }) });
    expect(run).toHaveBeenCalledTimes(1); expect(button).toBeDisabled();
  });
  it("wiederholt bei Verbindungsfehlern keinen Versand automatisch", async () => {
    run.mockRejectedValue(new Error("Verbindung unterbrochen"));
    openDialog();
    fireEvent.change(screen.getByLabelText("Firma", { exact: true }), { target: { value: tenantId } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /1 Kontakte für .* importieren & Zugang senden/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Verbindung unterbrochen"));
    expect(run).toHaveBeenCalledTimes(1);
  });
});
