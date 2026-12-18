-- Conversion: SMS über seven.io pro Firma, Portal-Erinnerungen, Zugangsdaten im Mail-Modus.
BEGIN;

ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS sms_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS sms_sender_name text;

CREATE TABLE IF NOT EXISTS public.sms_outbound (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  application_id uuid,
  to_number text NOT NULL,
  sender text NOT NULL,
  body text NOT NULL,
  kind text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'skipped')),
  provider_response text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sms_outbound_created_idx ON public.sms_outbound (created_at DESC);
GRANT SELECT ON public.sms_outbound TO authenticated;
GRANT ALL ON public.sms_outbound TO service_role;
ALTER TABLE public.sms_outbound ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read sms_outbound" ON public.sms_outbound;
CREATE POLICY "Admins read sms_outbound" ON public.sms_outbound FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.sms_optout (
  phone text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.sms_optout TO authenticated;
GRANT ALL ON public.sms_optout TO service_role;
ALTER TABLE public.sms_optout ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage sms_optout" ON public.sms_optout;
CREATE POLICY "Admins manage sms_optout" ON public.sms_optout FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Jede Portal-Erinnerung höchstens einmal pro Person.
CREATE TABLE IF NOT EXISTS public.portal_reminder_log (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);
GRANT SELECT ON public.portal_reminder_log TO authenticated;
GRANT ALL ON public.portal_reminder_log TO service_role;
ALTER TABLE public.portal_reminder_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read portal_reminder_log" ON public.portal_reminder_log;
CREATE POLICY "Admins read portal_reminder_log" ON public.portal_reminder_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

COMMIT;
