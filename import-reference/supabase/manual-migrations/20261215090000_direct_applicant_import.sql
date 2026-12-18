BEGIN;
-- Only new direct imports are covered; historical applications stay untouched.
CREATE UNIQUE INDEX IF NOT EXISTS applications_portal_import_email_unique
  ON public.applications (lower(email)) WHERE lead_source = 'portal_import';
NOTIFY pgrst, 'reload schema';
COMMIT;
