import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
const { ctx, search, send, resolve } = vi.hoisted(() => ({ ctx: vi.fn(), search: vi.fn(), send: vi.fn(), resolve: vi.fn() }));
vi.mock("@/lib/lead-mailing.functions", () => ({ getMailComposeContext: ctx, searchMailRecipients: search, sendPortalMail: send, resolveRecipientByEmail: resolve }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/mail/MailTemplatePicker", () => ({ MailTemplatePicker: () => null }));
vi.mock("@/components/mail/MailAttachments", () => ({ AttachmentPicker: () => null }));
import { ComposeMailDialog } from "@/components/mail/ComposeMailDialog";

const anna = { type: "applicant" as const, name: "Anna Alt", email: "anna@example.com", profile_id: null, application_id: "11111111-1111-4111-8111-111111111111", tenant_id: "t1" };
const bert = { type: "employee" as const, name: "Bert Berg", email: "bert@example.com", profile_id: "22222222-2222-4222-8222-222222222222", application_id: null, tenant_id: "t1" };

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  ctx.mockResolvedValue({ senders: [{ tenant_id: "t1", name: "Muster GmbH", sender_email: "info@muster.de", sender_name: "Muster" }], recipient: anna, hasResendKey: true });
  search.mockResolvedValue({ results: [bert] });
  resolve.mockResolvedValue({ match: null });
  send.mockResolvedValue({ ok: true, sent: 3, failed: [] });
});

async function openWithExtras() {
  render(<ComposeMailDialog open onOpenChange={() => {}} applicationId={anna.application_id} />);
  await screen.findByText("anna@example.com");
  fireEvent.click(screen.getByRole("button", { name: "BCC / Weitere Empfänger hinzufügen" }));
  const input = screen.getByLabelText("BCC / Weitere Empfänger");
  fireEvent.change(input, { target: { value: "Bert" } });
  fireEvent.click(await screen.findByRole("button", { name: /Bert Berg/ }));
  fireEvent.change(input, { target: { value: "Frei@Example.com" } });
  fireEvent.click(screen.getByRole("button", { name: /frei@example\.com/ }));
  return within(screen.getByRole("list", { name: "Weitere Empfänger" }));
}

describe("E-Mail-Dialog: mehrere Empfänger", () => {
  it("fügt Kontakte und freie Adressen als Badges hinzu und entfernt sie per x", async () => {
    const list = await openWithExtras();
    expect(list.getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(list.getByRole("button", { name: "Bert Berg entfernen" }));
    expect(list.getAllByRole("listitem")).toHaveLength(1);
    expect(list.queryByText("Bert Berg")).not.toBeInTheDocument();
  });

  it("übergibt alle Empfänger einzeln an den Versand", async () => {
    await openWithExtras();
    fireEvent.change(screen.getByLabelText("Betreff"), { target: { value: "Info" } });
    fireEvent.change(screen.getByLabelText("Nachricht"), { target: { value: "Hallo" } });
    fireEvent.click(screen.getByRole("button", { name: "An 3 Empfänger einzeln senden" }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0]?.[0].data).toMatchObject({
      to: "anna@example.com", applicationId: anna.application_id,
      recipients: [
        { email: "bert@example.com", name: "Bert Berg", profileId: bert.profile_id, applicationId: null },
        { email: "frei@example.com", name: null, profileId: null, applicationId: null },
      ],
    });
  });

  it("nimmt dieselbe Adresse nicht doppelt auf", async () => {
    const list = await openWithExtras();
    const input = screen.getByLabelText("BCC / Weitere Empfänger");
    fireEvent.change(input, { target: { value: "anna@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /anna@example\.com/ }));
    expect(list.getAllByRole("listitem")).toHaveLength(2);
  });
});
