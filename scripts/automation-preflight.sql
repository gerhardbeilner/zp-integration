-- READ ONLY. Run on the existing self-hosted database BEFORE approving migration.
BEGIN READ ONLY;
SELECT current_database(), current_user, version();
SELECT table_name,column_name,data_type FROM information_schema.columns
 WHERE table_schema='public' AND (table_name LIKE 'bot_%' OR table_name LIKE 'automation_%' OR table_name='user_roles') ORDER BY table_name,ordinal_position;
SELECT tablename,policyname,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='public' AND (tablename LIKE 'bot_%' OR tablename LIKE 'automation_%');
SELECT p.proname,pg_get_function_identity_arguments(p.oid),p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (p.proname LIKE 'bot_%' OR p.proname LIKE 'automation_%' OR p.proname='has_role');
SELECT rolname,rolsuper,rolbypassrls FROM pg_roles WHERE rolname IN ('authenticator','authenticated','service_role','automation_worker');
SELECT id,public FROM storage.buckets WHERE id IN ('documents','automation-artifacts');
ROLLBACK;
