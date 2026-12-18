import { isPortalConfigured } from "@/lib/portal-connection";
import { useEffect, useState } from "react";
import { useTenant } from "@/contexts/TenantContext";
import { buildSupportHref } from "@/lib/whatsapp-support";
import { supabase } from "@/integrations/supabase/client";

export interface WhatsAppSupport {
  enabled: boolean;
  /** Fertiger Link (wa.me/… oder eine hinterlegte vollständige URL) */
  href: string | null;
}

const EMPTY: WhatsAppSupport = { enabled: false, href: null };

let cache: WhatsAppSupport | null = null;
let inflight: Promise<WhatsAppSupport> | null = null;

/** Baut aus Nummer oder Link eine gültige WhatsApp-URL. */
export function buildWhatsAppHref(raw: string | null | undefined): string | null {
  return buildSupportHref(raw);
}

async function load(): Promise<WhatsAppSupport> {
  if (!isPortalConfigured()) return EMPTY;
  if (cache) return cache;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const { data, error } = await (supabase.rpc as any)("get_public_whatsapp_support");
      if (error) console.warn("[whatsapp-support] konnte nicht geladen werden:", error.message);
      const row = Array.isArray(data) ? data[0] : data;
      const enabled = !!row?.whatsapp_enabled;
      const href = enabled ? buildWhatsAppHref(row?.whatsapp_number) : null;
      cache = { enabled: enabled && !!href, href };
    } catch (e: any) {
      console.warn("[whatsapp-support] Fehler:", e?.message ?? e);
      cache = EMPTY;
    } finally {
      inflight = null;
    }
    return cache ?? EMPTY;
  })();
  return inflight;
}

export function useWhatsAppSupport(): WhatsAppSupport {
  const { tenant } = useTenant();
  const [state, setState] = useState<WhatsAppSupport>(cache ?? EMPTY);

  useEffect(() => {
    let active = true;
    (async () => {
      if(tenant?.id){
        const {data,error}=await (supabase.rpc as any)('get_public_tenant_support',{p_tenant:tenant.id});
        const row=Array.isArray(data)?data[0]:data;
        if(!error&&row&&row.whatsapp_enabled!==null){
          const href=row.whatsapp_enabled?buildSupportHref(row.whatsapp_number,row.whatsapp_greeting??''):null;
          if(active)setState({enabled:!!href,href});return;
        }
        if(tenant.whatsapp_number){const href=buildSupportHref(tenant.whatsapp_number);if(active)setState({enabled:!!href,href});return;}
      }
      const support=await load();if(active)setState(support);
    })();
    return () => { active = false; };
  }, [tenant?.id,tenant?.whatsapp_number]);

  return state;
}

/** Cache leeren, damit Admin-Änderungen sofort greifen. */
export function resetWhatsAppSupportCache() {
  cache = null;
}
