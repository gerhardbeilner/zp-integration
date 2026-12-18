-- APPLY MANUALLY via: bash scripts/migrate.sh
-- Alte, komplette Storage-Adressen (z. B. api.mb-portal.com) in reine Pfade umschreiben.
-- Nur UPDATE, keine Löschung. Einträge mit reinem Pfad bleiben unverändert.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('kyc_verifications','id_front_url','kyc-documents'),
    ('kyc_verifications','id_back_url','kyc-documents'),
    ('kyc_verifications','selfie_url','kyc-documents'),
    ('profiles','id_front_url','kyc-documents'),
    ('profiles','id_back_url','kyc-documents'),
    ('profiles','signature_url','signatures'),
    ('profiles','contract_pdf_url','documents'),
    ('employee_contracts','signature_image_url','signatures'),
    ('signed_contracts','signature_image_url','signatures'),
    ('signed_contracts','pdf_url','documents'),
    ('employee_contract_overrides','pdf_url','documents'),
    ('employee_contracts','pdf_url','documents'),
    ('contracts','signature_image_url','signatures'),
    ('contracts','pdf_url','documents')
  ) AS t(tbl, col, bucket) LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema='public' AND table_name=r.tbl AND column_name=r.col) THEN
      EXECUTE format(
        'UPDATE public.%I SET %I = regexp_replace(split_part(%I, ''?'', 1), ''^https?://[^/]+/storage/v1/object/(public|sign|authenticated)/%s/'', '''')
           WHERE %I ~ ''^https?://[^/]+/storage/v1/object/(public|sign|authenticated)/%s/''',
        r.tbl, r.col, r.col, r.bucket, r.col, r.bucket);
    END IF;
  END LOOP;
END $$;
