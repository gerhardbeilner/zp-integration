-- Additive migration for the existing self-hosted portal. No records are deleted
-- or detached, including templates, employees, contracts and applications.
BEGIN;
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS privacy_html text,
  ADD COLUMN IF NOT EXISTS imprint_text text;
ALTER TABLE public.landing_pages ADD COLUMN IF NOT EXISTS archived_at timestamptz;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenants_archive_offline' AND conrelid = 'public.tenants'::regclass) THEN
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_archive_offline CHECK (archived_at IS NULL OR is_active = false);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'landing_archive_offline' AND conrelid = 'public.landing_pages'::regclass) THEN
    ALTER TABLE public.landing_pages ADD CONSTRAINT landing_archive_offline CHECK (archived_at IS NULL OR is_published = false);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_archived_landing_publication()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _parent_archived timestamptz;
BEGIN
  IF NEW.is_published AND NEW.tenant_id IS NOT NULL THEN
    SELECT archived_at INTO _parent_archived FROM public.tenants WHERE id = NEW.tenant_id FOR SHARE;
    IF _parent_archived IS NOT NULL THEN RAISE EXCEPTION 'Bitte zuerst die Firma wiederherstellen.'; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_archived_landing_publication() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_archived_landing_publication ON public.landing_pages;
CREATE TRIGGER trg_guard_archived_landing_publication BEFORE INSERT OR UPDATE ON public.landing_pages
  FOR EACH ROW EXECUTE FUNCTION public.guard_archived_landing_publication();

-- Atomic administrator-only archive; every foreign-key relationship survives.
CREATE OR REPLACE FUNCTION public.set_portal_archive(_kind text, _id uuid, _archived boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Nur Administratoren dürfen archivieren.';
  END IF;
  IF _kind = 'tenant' THEN
    UPDATE public.tenants SET archived_at = CASE WHEN _archived THEN now() ELSE NULL END,
      is_active = false WHERE id = _id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Firma nicht gefunden.'; END IF;
    IF _archived THEN
      UPDATE public.landing_pages SET archived_at = now(), is_published = false
        WHERE tenant_id = _id AND archived_at IS NULL;
    END IF;
  ELSIF _kind = 'landing' THEN
    IF NOT _archived AND EXISTS (
      SELECT 1 FROM public.landing_pages l JOIN public.tenants t ON t.id = l.tenant_id
      WHERE l.id = _id AND t.archived_at IS NOT NULL
    ) THEN RAISE EXCEPTION 'Bitte zuerst die zugehörige Firma wiederherstellen.'; END IF;
    UPDATE public.landing_pages SET archived_at = CASE WHEN _archived THEN now() ELSE NULL END,
      is_published = false WHERE id = _id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Landingpage nicht gefunden.'; END IF;
  ELSE RAISE EXCEPTION 'Unbekannter Archivtyp.';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_portal_archive(text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_portal_archive(text, uuid, boolean) TO authenticated;

-- Public projection only: no SMTP credentials, signatures, applicant or staff data.
-- Legal information remains available even after archiving a company.
CREATE OR REPLACE FUNCTION public.get_portal_legal(_domain text, _tenant_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', t.id, 'name', t.name, 'company_address', t.company_address,
    'company_city', t.company_city, 'company_ceo_name', t.company_ceo_name,
    'company_email', t.company_email, 'company_phone', t.company_phone,
    'company_register_court', t.company_register_court,
    'company_register_number', t.company_register_number,
    'privacy_html', t.privacy_html, 'imprint_text', t.imprint_text
  ) FROM public.tenants t
  WHERE (_tenant_id IS NOT NULL AND t.id = _tenant_id)
    OR (_tenant_id IS NULL AND (
      lower(t.domain) = lower(trim(_domain))
      OR lower(trim(_domain)) = ANY(t.domain_aliases)
      OR lower(t.primary_domain) = lower(trim(_domain))
    ))
  ORDER BY (t.archived_at IS NULL) DESC, t.id LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_portal_legal(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_portal_legal(text, uuid) TO anon, authenticated, service_role;

-- Existing admin SELECT policies still include archived rows; staff read paths
-- are deliberately unchanged. No public access to the tenants base table.
NOTIFY pgrst, 'reload schema';
COMMIT;