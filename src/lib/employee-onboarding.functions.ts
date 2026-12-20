import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { escapeLike } from "@/lib/like-escape";

export interface ApplicationPrefill {
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  street: string | null;
  zipCode: string | null;
  city: string | null;
}

/**
 * Lädt vorhandene Angaben aus der eigenen Bewerbung (Abgleich nur über die
 * bestätigte E-Mail-Adresse des eingeloggten Mitarbeiters), damit nichts
 * doppelt eingetippt werden muss.
 */
export const prefillMyProfileFromApplication = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ApplicationPrefill> => {
    const claims = context.claims as Record<string, unknown> | undefined;
    const email = (typeof claims?.["email"] === "string" ? claims["email"] : "").trim().toLowerCase();
    if (!email) {
      return { firstName: null, lastName: null, phone: null, street: null, zipCode: null, city: null };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: prof } = await db
      .from("profiles")
      .select("tenant_id, application_id")
      .eq("user_id", context.userId)
      .maybeSingle();

    let app: any = null;
    if (prof?.application_id) {
      const { data } = await db
        .from("applications")
        .select("first_name, last_name, phone, street, zip_code, city")
        .eq("id", prof.application_id)
        .maybeSingle();
      app = data;
    }

    if (!app) {
      let q = db
        .from("applications")
        .select("first_name, last_name, phone, street, zip_code, city")
        .ilike("email", escapeLike(email))
        .order("created_at", { ascending: false })
        .limit(1);
      if (prof?.tenant_id) q = q.eq("tenant_id", prof.tenant_id);
      const { data } = await q;
      app = Array.isArray(data) ? data[0] : null;
    }

    return {
      firstName: app?.first_name?.trim() || null,
      lastName: app?.last_name?.trim() || null,
      phone: app?.phone?.trim() || null,
      street: app?.street?.trim() || null,
      zipCode: app?.zip_code?.trim() || null,
      city: app?.city?.trim() || null,
    };
  });