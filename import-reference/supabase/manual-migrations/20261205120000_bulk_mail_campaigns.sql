-- Manuelle Sammel-Mails an Bewerber und Mitarbeiter (ohne Tageslimit).
BEGIN;

CREATE TABLE IF NOT EXISTS public.bulk_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'paused', 'completed', 'cancelled')),
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_count int NOT NULL DEFAULT 0,
  sent_count int NOT NULL DEFAULT 0,
  failed_count int NOT NULL DEFAULT 0,
  skipped_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bulk_campaigns TO authenticated;
GRANT ALL ON public.bulk_campaigns TO service_role;

ALTER TABLE public.bulk_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage bulk_campaigns" ON public.bulk_campaigns;
CREATE POLICY "Admins manage bulk_campaigns"
  ON public.bulk_campaigns FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.bulk_campaign_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.bulk_campaigns(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  application_id uuid REFERENCES public.applications(id) ON DELETE SET NULL,
  profile_id uuid,
  email text NOT NULL,
  salutation text,
  first_name text,
  last_name text,
  company_name text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  reason text,
  provider_id text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bulk_campaign_recipients TO authenticated;
GRANT ALL ON public.bulk_campaign_recipients TO service_role;

ALTER TABLE public.bulk_campaign_recipients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage bulk_campaign_recipients" ON public.bulk_campaign_recipients;
CREATE POLICY "Admins manage bulk_campaign_recipients"
  ON public.bulk_campaign_recipients FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE INDEX IF NOT EXISTS idx_bulk_recipients_campaign_status
  ON public.bulk_campaign_recipients (campaign_id, status, created_at);

-- Atomare Reservierung der nächsten wartenden Empfänger einer laufenden Kampagne
CREATE OR REPLACE FUNCTION public.claim_bulk_recipients(
  p_campaign_id uuid,
  p_limit int DEFAULT 10
)
RETURNS SETOF public.bulk_campaign_recipients
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT r.id
    FROM public.bulk_campaign_recipients r
    JOIN public.bulk_campaigns c ON c.id = r.campaign_id
    WHERE r.campaign_id = p_campaign_id
      AND c.status = 'running'
      AND r.status = 'queued'
    ORDER BY r.created_at ASC, r.id ASC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 10), 50))
    FOR UPDATE OF r SKIP LOCKED
  )
  UPDATE public.bulk_campaign_recipients r
  SET status = 'sending'
  FROM picked
  WHERE r.id = picked.id
  RETURNING r.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_bulk_recipients(uuid, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_bulk_recipients(uuid, int) TO service_role;

COMMIT;