import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeMailAddress } from "@/lib/lead-mailing";
import { loadStandardContractTemplate } from "@/lib/standard-contract";
import { formatGermanDate, resolveContractPlaceholders } from "@/lib/contract-utils";

async function requireRole(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => String(r.role));
  if (roles.includes("admin")) return "admin" as const;
  throw new Error("Nicht autorisiert");
}

// ── Postfach-Fächer ──────────────────────────────────────────────────────────
export const listMailFolders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [{ data: folders, error: fErr }, { data: links, error: lErr }] = await Promise.all([
      db.from("mail_folders").select("id, name, color, sort").order("sort").order("created_at"),
      db.from("mail_thread_folders").select("peer_email, folder_id"),
    ]);
    if (fErr) throw new Error(fErr.message);
    if (lErr) throw new Error(lErr.message);
    const byPeer: Record<string, string> = {};
    for (const l of links ?? []) byPeer[normalizeMailAddress(l.peer_email)] = l.folder_id;
    return { folders: (folders ?? []) as { id: string; name: string; color: string; sort: number }[], byPeer };
  });

export const createMailFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ name: z.string().trim().min(1).max(60), color: z.string().max(20).optional() }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await (supabaseAdmin as any)
      .from("mail_folders")
      .insert({ name: data.name, color: data.color || "#6366f1", sort: 100 })
      .select("id, name, color, sort")
      .single();
    if (error) throw new Error(error.message);
    return row as { id: string; name: string; color: string; sort: number };
  });

export const renameMailFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(60) }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("mail_folders").update({ name: data.name }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteMailFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("mail_folders").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const assignThreadFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ peer: z.string().min(3), folderId: z.string().uuid().nullable() }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const peer = normalizeMailAddress(data.peer);
    if (!data.folderId) {
      const { error } = await db.from("mail_thread_folders").delete().eq("peer_email", peer).eq("kind", "all");
      if (error) throw new Error(error.message);
      return { ok: true };
    }
    const { error } = await db.from("mail_thread_folders").upsert(
      { peer_email: peer, kind: "all", folder_id: data.folderId, updated_at: new Date().toISOString() },
      { onConflict: "peer_email,kind" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ── Antwort-Bausteine ────────────────────────────────────────────────────────
export const listReplySnippets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any)
      .from("reply_snippets").select("id, name, body, sort").order("sort").order("created_at");
    if (error) throw new Error(error.message);
    return (data ?? []) as { id: string; name: string; body: string; sort: number }[];
  });

export const saveReplySnippet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(80),
    body: z.string().trim().min(1).max(2000),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    if (data.id) {
      const { error } = await db.from("reply_snippets").update({ name: data.name, body: data.body }).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id, name: data.name, body: data.body };
    }
    const { data: row, error } = await db.from("reply_snippets").insert({ name: data.name, body: data.body, sort: 100 }).select("id, name, body").single();
    if (error) throw new Error(error.message);
    return row as { id: string; name: string; body: string };
  });

export const deleteReplySnippet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("reply_snippets").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ── Kontakt-Erinnerungen („Was wir wissen“) ──────────────────────────────────
export const getContactMemory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ peerKey: z.string().min(2).max(200) }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await (supabaseAdmin as any).from("contact_memories").select("summary, updated_at").eq("peer_key", data.peerKey.toLowerCase()).maybeSingle();
    return { summary: (row?.summary as string) ?? "", updatedAt: (row?.updated_at as string) ?? null };
  });

export const saveContactMemory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ peerKey: z.string().min(2).max(200), summary: z.string().max(4000) }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("contact_memories").upsert(
      { peer_key: data.peerKey.toLowerCase(), summary: data.summary.trim(), updated_at: new Date().toISOString() },
      { onConflict: "peer_key" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ── Arbeitsvertrag aus dem Postfach ──────────────────────────────────────────
export const getPostfachContractPrefill = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    peer: z.string().min(3),
    tenantId: z.string().uuid().nullable().optional(),
    applicationId: z.string().uuid().nullable().optional(),
    profileId: z.string().uuid().nullable().optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [{ data: app }, { data: prof }, { data: tenants }] = await Promise.all([
      data.applicationId
        ? db.from("applications").select("first_name, last_name, street, zip_code, city, employment_type, tenant_id").eq("id", data.applicationId).maybeSingle()
        : db.from("applications").select("first_name, last_name, street, zip_code, city, employment_type, tenant_id").ilike("email", data.peer).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      data.profileId
        ? db.from("profiles").select("full_name, street, zip_code, city, employment_type, employment_start_date, tenant_id").eq("id", data.profileId).maybeSingle()
        : Promise.resolve({ data: null }),
      db.from("tenants").select("id, name, company_ceo_name, company_address, company_city").is("archived_at", null).order("name"),
    ]);
    const fullName = prof?.full_name || [app?.first_name, app?.last_name].filter(Boolean).join(" ") || "";
    const street = prof?.street || app?.street || "";
    const zipCity = [prof?.zip_code || app?.zip_code, prof?.city || app?.city].filter(Boolean).join(" ");
    const address = [street, zipCity].filter(Boolean).join(", ");
    const employmentType = (prof?.employment_type || app?.employment_type || "Minijob") as string;
    const tenantId = data.tenantId || prof?.tenant_id || app?.tenant_id || tenants?.[0]?.id || "";
    return {
      fullName,
      address,
      employmentType,
      startDate: prof?.employment_start_date || new Date().toISOString().slice(0, 10),
      tenantId,
      tenants: (tenants ?? []) as { id: string; name: string; company_ceo_name: string | null; company_address: string | null; company_city: string | null }[],
    };
  });

export const buildPostfachContractPdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    tenantId: z.string().uuid(),
    employmentType: z.enum(["Minijob", "Teilzeit", "Vollzeit"]),
    fullName: z.string().trim().min(2).max(150),
    address: z.string().trim().max(250).default(""),
    startDate: z.string().min(4).max(40),
    customText: z.string().max(40000).optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await requireRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [{ data: tenant }, standardTemplate] = await Promise.all([
      db.from("tenants").select("name, company_ceo_name, company_address, company_city").eq("id", data.tenantId).maybeSingle(),
      loadStandardContractTemplate(db, data.employmentType),
    ]);
    const rawTemplate = data.customText?.trim() || standardTemplate;
    const [firstName, ...rest] = data.fullName.split(" ");
    const rendered = resolveContractPlaceholders(rawTemplate, {
      firstName: firstName ?? "",
      lastName: rest.join(" "),
      address: data.address,
      city: tenant?.company_city ?? "",
      employmentType: data.employmentType,
      companyName: tenant?.name ?? "",
      companyCeoName: tenant?.company_ceo_name ?? "",
      companyAddress: tenant?.company_address ?? "",
      startDate: formatGermanDate(data.startDate),
    });

    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const marginX = 50;
    const maxWidth = pageWidth - marginX * 2;
    let page = pdf.addPage([pageWidth, pageHeight]);
    let y = pageHeight - 50;

    const sanitize = (s: string) =>
      s.replace(/[\u2018\u2019\u201A\u201B]/g, "'").replace(/[\u201C\u201D\u201E\u201F]/g, '"')
        .replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/\u00A0/g, " ").replace(/[^\x20-\xFF]/g, "");

    for (const rawLine of rendered.split("\n")) {
      const line = rawLine.trimEnd();
      if (!line) { y -= 7; continue; }
      const isHeading = /^§\s?\d+/.test(line) || /^ARBEITSVERTRAG/i.test(line);
      if (isHeading && y - 54 < 55) { page = pdf.addPage([pageWidth, pageHeight]); y = pageHeight - 50; }
      const useFont = isHeading ? fontBold : font;
      const size = isHeading ? 11 : 10;
      const lh = size + 4;
      const words = sanitize(line).split(/\s+/);
      let cur = "";
      const lines: string[] = [];
      for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (useFont.widthOfTextAtSize(test, size) > maxWidth) { if (cur) lines.push(cur); cur = w; }
        else cur = test;
      }
      if (cur) lines.push(cur);
      for (const l of lines) {
        if (y - lh < 55) { page = pdf.addPage([pageWidth, pageHeight]); y = pageHeight - 50; }
        page.drawText(l, { x: marginX, y, size, font: useFont, color: rgb(0.1, 0.1, 0.1) });
        y -= lh;
      }
    }

    const bytes = await pdf.save();
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const safeName = data.fullName.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, "_").slice(0, 40);
    return {
      renderedText: rendered,
      filename: `Arbeitsvertrag_${safeName}.pdf`,
      base64: btoa(bin),
    };
  });