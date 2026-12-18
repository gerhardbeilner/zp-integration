import { z } from "zod";

export const ApplicantImportInput = z.object({
  tenantId: z.string().uuid(),
  consentConfirmed: z.literal(true),
  fileName: z.string().trim().max(300),
  row: z.object({
    firstName: z.string().trim().max(120),
    lastName: z.string().trim().max(120),
    email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
    phone: z.string().trim().max(60).nullable(),
  }).refine((r) => !!r.firstName && !!r.lastName, "Vorname und Nachname fehlen"),
});
export type ApplicantImportRequest = z.infer<typeof ApplicantImportInput>;
export type ApplicantImportResult = {
  email: string;
  status: "created" | "duplicate" | "account_failed";
  mail: "sent" | "failed" | "not_attempted";
  sms: "sent" | "failed" | "skipped" | "not_attempted";
  note?: string;
};
