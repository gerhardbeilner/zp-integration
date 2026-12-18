import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicantImportInput } from "@/lib/applicant-import";
const mocks = vi.hoisted(() => ({ account: vi.fn(), mail: vi.fn(), sms: vi.fn() }));
vi.mock("@/lib/portal-account.server", () => ({ createPortalAccountForApplication: mocks.account }));
vi.mock("@/lib/portal-mail.server", () => ({ sendPortalMail: mocks.mail }));
vi.mock("@/lib/sms.server", () => ({ sendCompanySms: mocks.sms }));
import { importApplicant } from "@/lib/applicant-import.server";
const input = {
  tenantId: "00000000-0000-4000-8000-000000000001", consentConfirmed: true, fileName: "leads.csv",
  row: { firstName: "Anna", lastName: "Muster", email: "ANNA@example.org", phone: "01701234567" },
};
function database({ duplicate = false, duplicateError = false, insertCode = "", archived = false } = {}) {
  const insert = vi.fn();
  const db = { from: vi.fn((table: string) => {
    const q: any = {
      select: vi.fn(() => q), eq: vi.fn(() => q), ilike: vi.fn(() => q),
      limit: vi.fn(async () => ({ data: duplicate ? [{ id: "old" }] : [], error: duplicateError ? { message: "offline" } : null })),
      insert: vi.fn((row: unknown) => { insert(row); return q; }),
      single: vi.fn(async () => ({ data: insertCode ? null : { id: "app-1" }, error: insertCode ? { code: insertCode } : null })),
      maybeSingle: vi.fn(async () => ({ data: { id: input.tenantId, name: "Musterfirma", domain: "example.org", archived_at: archived ? "2026-01-01" : null }, error: null })),
    };
    return q;
  }) };
  return { db, insert };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.account.mockResolvedValue({ access: { email: "anna@example.org", password: "test-only-password", login_url: "https://portal.example.org/login" }, userId: "user-1" });
  mocks.mail.mockResolvedValue({ ok: true }); mocks.sms.mockResolvedValue({ status: "sent" });
});
describe("Direktimport von Bewerbern", () => {
  it("verlangt eine Firma und ausdrücklich bestätigte Kontaktberechtigung", () => {
    expect(ApplicantImportInput.safeParse({ ...input, consentConfirmed: false }).success).toBe(false);
    expect(ApplicantImportInput.safeParse({ ...input, tenantId: "pool" }).success).toBe(false);
    expect(ApplicantImportInput.safeParse({ ...input, row: { ...input.row, firstName: "" } }).success).toBe(false);
  });
  it("erstellt Konto und Zugangsmail/SMS, ohne in altes Lead-Mailing einzureihen", async () => {
    const { db, insert } = database();
    const result = await importApplicant(db, input);
    expect(result).toEqual({ email: "anna@example.org", status: "created", mail: "sent", sms: "sent" });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: input.tenantId, lead_mail_status: null, lead_source: "portal_import", booking_status: "none" }));
    expect(mocks.account).toHaveBeenCalledWith(db, expect.objectContaining({ tenantId: input.tenantId, applicationId: "app-1" }));
    expect(mocks.mail).toHaveBeenCalledWith(expect.objectContaining({ tenantId: input.tenantId, requestId: "portal-access-app-1", link: "https://portal.example.org/login" }));
    expect(mocks.sms).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain("test-only-password");
  });
  it("überspringt bestehende Bewerbungen ohne Kontoänderung oder Nachrichten", async () => {
    const { db, insert } = database({ duplicate: true });
    expect((await importApplicant(db, input)).status).toBe("duplicate");
    expect(insert).not.toHaveBeenCalled(); expect(mocks.account).not.toHaveBeenCalled();
    expect(mocks.mail).not.toHaveBeenCalled(); expect(mocks.sms).not.toHaveBeenCalled();
  });
  it("behandelt einen gleichzeitigen Import ohne zweite Kontoanlage", async () => {
    const { db } = database({ insertCode: "23505" });
    expect((await importApplicant(db, input)).status).toBe("duplicate");
    expect(mocks.account).not.toHaveBeenCalled();
  });
  it("bricht bei fehlgeschlagener Duplikatprüfung ohne Schreiben ab", async () => {
    const { db, insert } = database({ duplicateError: true });
    await expect(importApplicant(db, input)).rejects.toThrow("Vorhandene Bewerbungen");
    expect(insert).not.toHaveBeenCalled();
  });
  it("setzt ein bestehendes Login nicht zurück und verschickt keine falschen Zugangsdaten", async () => {
    mocks.account.mockResolvedValue({ access: null, userId: null });
    const { db } = database();
    expect((await importApplicant(db, input)).status).toBe("account_failed");
    expect(mocks.mail).not.toHaveBeenCalled(); expect(mocks.sms).not.toHaveBeenCalled();
  });
  it("weist archivierte Firmen ohne Schreiben zurück", async () => {
    const { db, insert } = database({ archived: true });
    await expect(importApplicant(db, input)).rejects.toThrow("aktive Firma");
    expect(insert).not.toHaveBeenCalled();
  });
  it("meldet Mail-Fehler und übersprungene SMS getrennt vom angelegten Konto", async () => {
    mocks.mail.mockResolvedValue({ ok: false }); mocks.sms.mockResolvedValue({ status: "skipped", reason: "opted_out" });
    const { db } = database();
    expect(await importApplicant(db, input)).toMatchObject({ status: "created", mail: "failed", sms: "skipped" });
  });
});
