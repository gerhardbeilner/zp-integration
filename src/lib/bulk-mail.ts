import { fixEmailTypos, normalizeMailAddress } from "./lead-mailing";

export type BulkExclusionReason =
  | "invalid_email"
  | "duplicate"
  | "unsubscribed_or_bounced"
  | "no_sender"
  | "recently_contacted";

export interface BulkCandidateInput {
  key: string;
  source: "application" | "employee";
  applicationId?: string | null;
  profileId?: string | null;
  tenantId: string | null;
  companyName: string | null;
  email: string | null;
  salutation?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  status?: string | null;
}

export interface EvaluatedBulkCandidate extends BulkCandidateInput {
  normalizedEmail: string;
  ready: boolean;
  reason: BulkExclusionReason | null;
  overrideAllowed: boolean;
  senderEmail: string | null;
  lastContactedAt: string | null;
}

export interface BulkEvaluationSummary {
  items: EvaluatedBulkCandidate[];
  counts: {
    total: number;
    ready: number;
    recently_contacted: number;
    unsubscribed_or_bounced: number;
    no_sender: number;
    invalid_email: number;
    duplicate: number;
  };
  perSender: { senderEmail: string; count: number }[];
}

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i;

export function renderBulkTemplate(
  tpl: string,
  vars: { salutation?: string | null; firstName?: string | null; lastName?: string | null; companyName?: string | null },
): string {
  const anrede = (vars.salutation ?? "").trim() || "Guten Tag";
  const vorname = (vars.firstName ?? "").trim();
  const nachname = (vars.lastName ?? "").trim();
  const firma = (vars.companyName ?? "").trim();
  return tpl
    .replace(/\{Anrede\}/gi, anrede)
    .replace(/\{Vorname\}/gi, vorname)
    .replace(/\{Nachname\}/gi, nachname)
    .replace(/\{Firma\}/gi, firma)
    .replace(/  +/g, " ");
}

export function evaluateBulkCandidates(
  candidates: BulkCandidateInput[],
  opts: {
    activeSendersByTenant: Record<string, string>;
    blockedEmails: Set<string>;
    lastContactByEmail: Record<string, string>;
    recentDays: number;
    now?: Date;
  },
): BulkEvaluationSummary {
  const nowMs = (opts.now ?? new Date()).getTime();
  const cutoffMs = opts.recentDays > 0 ? nowMs - opts.recentDays * 24 * 60 * 60 * 1000 : 0;
  const seen = new Set<string>();
  const senderCounts = new Map<string, number>();

  const counts = {
    total: candidates.length,
    ready: 0,
    recently_contacted: 0,
    unsubscribed_or_bounced: 0,
    no_sender: 0,
    invalid_email: 0,
    duplicate: 0,
  };

  const items: EvaluatedBulkCandidate[] = candidates.map((c) => {
    const cleaned = fixEmailTypos(c.email ?? "");
    const normalizedEmail = normalizeMailAddress(cleaned);
    const senderEmail = c.tenantId ? opts.activeSendersByTenant[c.tenantId] ?? null : null;
    const lastContactedAt = normalizedEmail ? opts.lastContactByEmail[normalizedEmail] ?? null : null;

    if (!cleaned || !EMAIL_RE.test(cleaned)) {
      counts.invalid_email++;
      return { ...c, normalizedEmail, ready: false, reason: "invalid_email", overrideAllowed: false, senderEmail, lastContactedAt };
    }
    if (seen.has(normalizedEmail)) {
      counts.duplicate++;
      return { ...c, normalizedEmail, ready: false, reason: "duplicate", overrideAllowed: false, senderEmail, lastContactedAt };
    }
    seen.add(normalizedEmail);

    if (opts.blockedEmails.has(normalizedEmail)) {
      counts.unsubscribed_or_bounced++;
      return { ...c, normalizedEmail, ready: false, reason: "unsubscribed_or_bounced", overrideAllowed: false, senderEmail, lastContactedAt };
    }
    if (!senderEmail) {
      counts.no_sender++;
      return { ...c, normalizedEmail, ready: false, reason: "no_sender", overrideAllowed: false, senderEmail: null, lastContactedAt };
    }
    if (cutoffMs > 0 && lastContactedAt && new Date(lastContactedAt).getTime() >= cutoffMs) {
      counts.recently_contacted++;
      return { ...c, normalizedEmail, ready: false, reason: "recently_contacted", overrideAllowed: true, senderEmail, lastContactedAt };
    }

    counts.ready++;
    senderCounts.set(senderEmail, (senderCounts.get(senderEmail) ?? 0) + 1);
    return { ...c, normalizedEmail, ready: true, reason: null, overrideAllowed: false, senderEmail, lastContactedAt };
  });

  const perSender = Array.from(senderCounts.entries())
    .map(([senderEmail, count]) => ({ senderEmail, count }))
    .sort((a, b) => b.count - a.count);

  return { items, counts, perSender };
}