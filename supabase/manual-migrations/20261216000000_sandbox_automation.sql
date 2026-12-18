-- STAGED ONLY. Do not apply to production without reviewing scripts/automation-preflight.sql output and explicit approval.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN RAISE EXCEPTION 'Preflight: has_role missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='automation_worker') THEN CREATE ROLE automation_worker NOLOGIN NOINHERIT; END IF;
END $$;
GRANT automation_worker TO authenticator;
GRANT USAGE ON SCHEMA public,storage TO automation_worker;
CREATE TABLE public.automation_settings(id boolean PRIMARY KEY DEFAULT true CHECK(id),max_workers int NOT NULL DEFAULT 2 CHECK(max_workers BETWEEN 1 AND 4),retention_days int NOT NULL DEFAULT 7 CHECK(retention_days BETWEEN 1 AND 30),mail_domain text NOT NULL DEFAULT 'tests.invalid');
INSERT INTO public.automation_settings(id) VALUES(true);
CREATE TABLE public.automation_banks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100),active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.automation_environments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bank_id uuid NOT NULL REFERENCES public.automation_banks(id),name text NOT NULL,origins jsonb NOT NULL CHECK(jsonb_typeof(origins)='array' AND jsonb_array_length(origins) BETWEEN 1 AND 20),authorization_ref text NOT NULL CHECK(length(authorization_ref) BETWEEN 10 AND 500),active boolean NOT NULL DEFAULT true);
CREATE INDEX ON public.automation_environments(bank_id);
CREATE FUNCTION public.automation_immutable_environment() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF (NEW.bank_id,NEW.origins) IS DISTINCT FROM (OLD.bank_id,OLD.origins) THEN RAISE EXCEPTION 'Create a new environment for changed targets'; END IF; RETURN NEW; END $$;
CREATE TRIGGER immutable_environment BEFORE UPDATE ON public.automation_environments FOR EACH ROW EXECUTE FUNCTION public.automation_immutable_environment();
CREATE TABLE public.automation_versions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),flow_id uuid NOT NULL,environment_id uuid NOT NULL REFERENCES public.automation_environments(id),name text NOT NULL,version int NOT NULL CHECK(version>0),status text NOT NULL DEFAULT 'draft' CHECK(status IN('draft','tested','approved','disabled')),definition jsonb NOT NULL,created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(flow_id,version));
CREATE INDEX ON public.automation_versions(environment_id);
CREATE TABLE public.automation_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),version_id uuid NOT NULL REFERENCES public.automation_versions(id),reference text NOT NULL CHECK(length(reference) BETWEEN 1 AND 100),mailbox text NOT NULL,input_data jsonb NOT NULL DEFAULT '{}',synthetic_confirmed boolean NOT NULL CHECK(synthetic_confirmed),validation boolean NOT NULL DEFAULT false,status text NOT NULL DEFAULT 'draft' CHECK(status IN('draft','queued','running','paused','approval_required','succeeded','failed','cancelled')),current_step int NOT NULL DEFAULT 0,total_steps int NOT NULL,worker_id uuid,lease_id uuid,heartbeat_at timestamptz,manual boolean NOT NULL DEFAULT false,last_error text,screenshot_path text,created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz,expires_at timestamptz NOT NULL);
CREATE INDEX ON public.automation_runs(version_id);
CREATE INDEX ON public.automation_runs(status,created_at);
CREATE INDEX ON public.automation_runs(expires_at);
CREATE TABLE public.automation_workers(id uuid PRIMARY KEY,heartbeat_at timestamptz NOT NULL DEFAULT now(),active_run uuid REFERENCES public.automation_runs(id));
CREATE INDEX ON public.automation_workers(active_run);
CREATE TABLE public.automation_events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,run_id uuid NOT NULL REFERENCES public.automation_runs(id) ON DELETE CASCADE,kind text NOT NULL,message text NOT NULL CHECK(length(message)<=800),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.automation_events(run_id,id);
CREATE TABLE public.automation_commands(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_id uuid NOT NULL REFERENCES public.automation_runs(id) ON DELETE CASCADE,action text NOT NULL CHECK(action IN('pause','takeover','resume','approve','click','fill','check','select','screenshot')),selector text NOT NULL DEFAULT '',value text NOT NULL DEFAULT '',status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','claimed','done','rejected')),created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.automation_commands(run_id,status,created_at);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['automation_settings','automation_banks','automation_environments','automation_versions','automation_runs','automation_workers','automation_events','automation_commands'] LOOP
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,automation_worker',t);
 EXECUTE format('GRANT SELECT ON public.%I TO authenticated',t);
 EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY admin_read ON public.%I FOR SELECT TO authenticated USING (public.has_role(auth.uid(),''admin''))',t);
 END LOOP; END $$;
GRANT USAGE,SELECT ON SEQUENCE public.automation_events_id_seq TO service_role;
-- Definition and identity are immutable from creation; edits always append a version.
CREATE FUNCTION public.automation_immutable_version() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF (NEW.id,NEW.flow_id,NEW.environment_id,NEW.name,NEW.version,NEW.definition,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.flow_id,OLD.environment_id,OLD.name,OLD.version,OLD.definition,OLD.created_by,OLD.created_at) THEN RAISE EXCEPTION 'Version is immutable; create a new draft'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER immutable_version BEFORE UPDATE ON public.automation_versions FOR EACH ROW EXECUTE FUNCTION public.automation_immutable_version();
CREATE FUNCTION public.automation_save_version(_flow uuid,_environment uuid,_name text,_definition jsonb,_actor uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE n int; result uuid; BEGIN
 PERFORM pg_advisory_xact_lock(hashtext(_flow::text));
 SELECT coalesce(max(version),0)+1 INTO n FROM automation_versions WHERE flow_id=_flow;
 IF n>1 AND NOT EXISTS(SELECT 1 FROM automation_versions WHERE flow_id=_flow AND environment_id=_environment) THEN RAISE EXCEPTION 'Environment cannot change within a flow'; END IF;
 INSERT INTO automation_versions(flow_id,environment_id,name,version,definition,created_by) VALUES(_flow,_environment,_name,n,_definition,_actor) RETURNING id INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.automation_save_version(uuid,uuid,text,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.automation_save_version(uuid,uuid,text,jsonb,uuid) TO service_role;
-- Approval/queue/control serialize on the run row. Queue never accepts disabled or unapproved normal runs.
CREATE FUNCTION public.automation_control(_run uuid,_action text,_selector text,_value text,_actor uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r automation_runs; v automation_versions; BEGIN
 SELECT * INTO STRICT r FROM automation_runs WHERE id=_run FOR UPDATE;
 SELECT * INTO STRICT v FROM automation_versions WHERE id=r.version_id;
 IF _action='queue' THEN
  IF r.status<>'draft' OR r.expires_at<=now() OR NOT(r.synthetic_confirmed) OR NOT(v.status='approved' OR (r.validation AND v.status IN('draft','tested'))) THEN RAISE EXCEPTION 'Not eligible for execution'; END IF;
  IF NOT EXISTS(SELECT 1 FROM automation_environments e JOIN automation_banks b ON b.id=e.bank_id WHERE e.id=v.environment_id AND e.active AND b.active) THEN RAISE EXCEPTION 'Target disabled'; END IF;
  UPDATE automation_runs SET status='queued' WHERE id=_run;
 ELSIF _action='cancel' THEN
  IF r.status NOT IN('draft','queued','running','paused','approval_required') THEN RAISE EXCEPTION 'Run is terminal'; END IF;
  UPDATE automation_runs SET status='cancelled',finished_at=now(),input_data='{}',manual=false WHERE id=_run;
  UPDATE automation_commands SET status='rejected',value='' WHERE run_id=_run AND status IN('pending','claimed');
 ELSE
  IF r.heartbeat_at IS NULL OR r.heartbeat_at<now()-interval '30 seconds' THEN RAISE EXCEPTION 'No live session'; END IF;
  IF NOT ((_action IN('pause','takeover','screenshot') AND r.status IN('running','paused','approval_required')) OR (_action='resume' AND r.status='paused') OR (_action='approve' AND r.status='approval_required') OR (_action IN('click','fill','check','select') AND r.status='paused' AND r.manual)) THEN RAISE EXCEPTION 'Control not allowed'; END IF;
  IF EXISTS(SELECT 1 FROM automation_commands WHERE run_id=_run AND status IN('pending','claimed')) THEN RAISE EXCEPTION 'Previous command not acknowledged'; END IF;
  INSERT INTO automation_commands(run_id,action,selector,value,created_by) VALUES(_run,_action,_selector,_value,_actor);
 END IF;
 INSERT INTO automation_events(run_id,kind,message) VALUES(_run,'admin',left('Steuerung: '||_action,800));
END $$;
REVOKE ALL ON FUNCTION public.automation_control(uuid,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.automation_control(uuid,text,text,text,uuid) TO service_role;
-- All worker access goes through these fenced, limited RPCs. No user/employee tables are granted.
CREATE FUNCTION public.automation_claim(_worker uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r automation_runs; result jsonb; BEGIN
 IF auth.uid() IS DISTINCT FROM _worker THEN RAISE EXCEPTION 'Worker identity mismatch'; END IF;
 PERFORM pg_advisory_xact_lock(818214);
 INSERT INTO automation_workers(id) VALUES(_worker) ON CONFLICT(id) DO UPDATE SET heartbeat_at=now();
 UPDATE automation_runs SET status='failed',last_error='Worker-Lebenszeichen abgelaufen. Kein automatischer Neustart.',finished_at=now(),input_data='{}',manual=false WHERE status IN('running','paused','approval_required') AND heartbeat_at<now()-interval '30 seconds';
 IF EXISTS(SELECT 1 FROM automation_runs WHERE worker_id=_worker AND status IN('running','paused','approval_required')) THEN RETURN NULL; END IF;
 IF (SELECT count(*) FROM automation_runs WHERE status IN('running','paused','approval_required')) >= (SELECT max_workers FROM automation_settings WHERE id) THEN RETURN NULL; END IF;
 SELECT r0.* INTO r FROM automation_runs r0 JOIN automation_versions v ON v.id=r0.version_id JOIN automation_environments e ON e.id=v.environment_id JOIN automation_banks b ON b.id=e.bank_id
 WHERE r0.status='queued' AND r0.expires_at>now() AND e.active AND b.active AND (v.status='approved' OR (r0.validation AND v.status IN('draft','tested'))) ORDER BY r0.created_at FOR UPDATE OF r0 SKIP LOCKED LIMIT 1;
 IF r.id IS NULL THEN UPDATE automation_workers SET active_run=NULL WHERE id=_worker; RETURN NULL; END IF;
 UPDATE automation_runs SET status='running',worker_id=_worker,lease_id=gen_random_uuid(),heartbeat_at=now() WHERE id=r.id RETURNING * INTO r;
 UPDATE automation_workers SET active_run=r.id WHERE id=_worker;
 SELECT to_jsonb(r)||jsonb_build_object('definition',v.definition,'origins',e.origins) INTO result FROM automation_versions v JOIN automation_environments e ON e.id=v.environment_id WHERE v.id=r.version_id;
 INSERT INTO automation_events(run_id,kind,message) VALUES(r.id,'worker','Isolierte Sitzung gestartet.');
 RETURN result;
END $$;
CREATE FUNCTION public.automation_tick(_run uuid,_lease uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r automation_runs; c automation_commands; enabled boolean; BEGIN
 SELECT * INTO STRICT r FROM automation_runs WHERE id=_run FOR UPDATE;
 IF r.worker_id IS DISTINCT FROM auth.uid() OR r.lease_id IS DISTINCT FROM _lease OR r.heartbeat_at<now()-interval '30 seconds' THEN RAISE EXCEPTION 'Lease lost'; END IF;
 SELECT e.active AND b.active AND v.status<>'disabled' INTO enabled FROM automation_versions v JOIN automation_environments e ON e.id=v.environment_id JOIN automation_banks b ON b.id=e.bank_id WHERE v.id=r.version_id;
 IF NOT enabled OR r.expires_at<=now() THEN UPDATE automation_runs SET status='cancelled',finished_at=now(),input_data='{}',manual=false WHERE id=_run; r.status:='cancelled'; END IF;
 IF r.status IN('succeeded','failed','cancelled') THEN RETURN jsonb_build_object('status',r.status); END IF;
 UPDATE automation_runs SET heartbeat_at=now() WHERE id=_run;
 UPDATE automation_workers SET heartbeat_at=now() WHERE id=r.worker_id;
 SELECT * INTO c FROM automation_commands WHERE run_id=_run AND status='pending' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1;
 IF c.id IS NOT NULL THEN UPDATE automation_commands SET status='claimed' WHERE id=c.id; END IF;
 RETURN jsonb_build_object('status',r.status,'command',CASE WHEN c.id IS NULL THEN NULL ELSE to_jsonb(c) END);
END $$;
CREATE FUNCTION public.automation_report(_run uuid,_lease uuid,_patch jsonb,_event text DEFAULT NULL,_command uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r automation_runs; s text; BEGIN
 SELECT * INTO STRICT r FROM automation_runs WHERE id=_run FOR UPDATE;
 IF r.worker_id IS DISTINCT FROM auth.uid() OR r.lease_id IS DISTINCT FROM _lease OR r.heartbeat_at<now()-interval '30 seconds' THEN RAISE EXCEPTION 'Lease lost'; END IF;
 IF r.status IN('cancelled','failed','succeeded') THEN RETURN; END IF;
 s:=coalesce(_patch->>'status',r.status);
 IF s='succeeded' AND coalesce((_patch->>'current_step')::int,r.current_step)<>r.total_steps THEN RAISE EXCEPTION 'Incomplete run'; END IF;
 IF s NOT IN('running','paused','approval_required','succeeded','failed') THEN RAISE EXCEPTION 'Invalid worker status'; END IF;
 IF (_patch ? 'current_step') AND ((_patch->>'current_step')::int<r.current_step OR (_patch->>'current_step')::int>r.total_steps) THEN RAISE EXCEPTION 'Invalid progress'; END IF;
 UPDATE automation_runs SET status=s,current_step=coalesce((_patch->>'current_step')::int,current_step),manual=coalesce((_patch->>'manual')::boolean,manual),last_error=CASE WHEN _patch ? 'last_error' THEN left(_patch->>'last_error',800) ELSE last_error END,
 screenshot_path=CASE WHEN _patch ? 'screenshot_path' AND (_patch->>'screenshot_path') LIKE _run::text||'/'||_lease::text||'/%' THEN _patch->>'screenshot_path' ELSE screenshot_path END,
 heartbeat_at=now(),finished_at=CASE WHEN s IN('succeeded','failed') THEN now() ELSE NULL END,input_data=CASE WHEN s IN('succeeded','failed') THEN '{}'::jsonb ELSE input_data END WHERE id=_run;
 IF _event IS NOT NULL THEN INSERT INTO automation_events(run_id,kind,message) VALUES(_run,'worker',left(_event,800)); END IF;
 IF _command IS NOT NULL THEN UPDATE automation_commands SET status='done',value='' WHERE id=_command AND run_id=_run AND status='claimed'; END IF;
 IF s='succeeded' AND r.validation THEN UPDATE automation_versions SET status='tested' WHERE id=r.version_id AND status='draft'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.automation_claim(uuid),public.automation_tick(uuid,uuid),public.automation_report(uuid,uuid,jsonb,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.automation_claim(uuid),public.automation_tick(uuid,uuid),public.automation_report(uuid,uuid,jsonb,text,uuid) TO automation_worker;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM storage.buckets WHERE id='automation-artifacts' AND public) THEN RAISE EXCEPTION 'Existing artifacts bucket must be private'; END IF; END $$;
INSERT INTO storage.buckets(id,name,public) VALUES('automation-artifacts','automation-artifacts',false) ON CONFLICT(id) DO NOTHING;
CREATE FUNCTION public.automation_artifact_allowed(_name text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM automation_runs WHERE id::text=split_part(_name,'/',1) AND lease_id::text=split_part(_name,'/',2) AND worker_id=auth.uid() AND status IN('running','paused','approval_required') AND heartbeat_at>now()-interval '30 seconds' AND expires_at>now());
$$;
REVOKE ALL ON FUNCTION public.automation_artifact_allowed(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.automation_artifact_allowed(text) TO automation_worker;
GRANT INSERT ON storage.objects TO automation_worker;
CREATE POLICY automation_worker_upload ON storage.objects FOR INSERT TO automation_worker WITH CHECK(bucket_id='automation-artifacts' AND public.automation_artifact_allowed(name));
-- Admin reads/signed URLs go via authenticated portal functions and service client. No public object access.
NOTIFY pgrst,'reload schema';
COMMIT;
