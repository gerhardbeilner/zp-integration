import { getRequest } from "@tanstack/react-start/server";
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import type { LegalCompany } from "./portal-legal";

const getPortalLegal = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ domain: z.string().max(255), tenantId: z.string().uuid().nullable() }).parse(input))
  .handler(async ({ data }): Promise<{ company: LegalCompany | null; unavailable: boolean }> => {
    const url = process.env["SUPABASE_URL"] || import.meta.env.VITE_SUPABASE_URL;
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"] || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return { company: null, unavailable: true };
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      } },
    });
    try {
      const { data: company, error } = await db.rpc("get_portal_legal", { _domain: data.domain || new URL(getRequest().url).hostname.replace(/^portal\./, ""), _tenant_id: data.tenantId });
      return { company: error ? null : company as LegalCompany | null, unavailable: Boolean(error) };
    } catch {
      return { company: null, unavailable: true };
    }
  });

export function portalLegalOptions(domain: string, tenantId: string | null) {
  return queryOptions({ queryKey: ["portal-legal", domain, tenantId], queryFn: () => getPortalLegal({ data: { domain, tenantId } }), staleTime: 60_000 });
}