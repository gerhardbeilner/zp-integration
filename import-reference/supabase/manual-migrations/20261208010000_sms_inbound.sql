-- Eingehende SMS über Twilio + optionale Empfangsnummer pro Firma.
BEGIN;

ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS sms_reply_number text;

CREATE TABLE IF NOT EXISTS public.sms_inbound (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  application_id uuid,
  from_number text NOT NULL,
  to_number text NOT NULL,
  body text NOT NULL,
  provider_sid text UNIQUE,
  is_optout boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sms_inbound_created_idx ON public.sms_inbound (created_at DESC);
GRANT SELECT ON public.sms_inbound TO authenticated;
GRANT ALL ON public.sms_inbound TO service_role;
ALTER TABLE public.sms_inbound ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read sms_inbound" ON public.sms_inbound;
CREATE POLICY "Admins read sms_inbound" ON public.sms_inbound FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

COMMIT;
