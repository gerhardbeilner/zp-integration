BEGIN;
ALTER TABLE public.lead_messages ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE INDEX IF NOT EXISTS lead_messages_mailbox_idx ON public.lead_messages (peer_email, deleted_at, created_at DESC, id);
CREATE TABLE IF NOT EXISTS public.mail_thread_state (
  peer_email text PRIMARY KEY,
  read_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mail_thread_state TO authenticated;
GRANT ALL ON public.mail_thread_state TO service_role;
ALTER TABLE public.mail_thread_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mail_thread_state_admin ON public.mail_thread_state;
CREATE POLICY mail_thread_state_admin ON public.mail_thread_state FOR ALL TO authenticated
 USING (public.has_role(auth.uid(), 'admin'::public.app_role))
 WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Aggregation stays in PostgreSQL: only one page of conversation summaries leaves the database.
CREATE OR REPLACE FUNCTION public.portal_mail_threads(p_filter text DEFAULT 'received', p_q text DEFAULT '', p_offset integer DEFAULT 0, p_folder uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Nicht autorisiert'; END IF;
  WITH scoped AS (
    SELECT m.*, lower(coalesce(nullif(m.peer_email,''), CASE WHEN m.direction='in' THEN m.from_email ELSE m.to_email END)) AS peer
    FROM public.lead_messages m
    WHERE (CASE WHEN p_filter='trash' THEN m.deleted_at IS NOT NULL ELSE m.deleted_at IS NULL END)
      AND (p_filter<>'sent' OR m.direction='out')
  ), grouped AS (
    SELECT m.peer,
      (array_agg(jsonb_build_object('subject',m.subject,'body',left(coalesce(m.body_text,''),140),'direction',m.direction,'created_at',m.created_at,'opened',m.opened_at IS NOT NULL,'kind',m.kind,'tenant_id',m.tenant_id) ORDER BY m.created_at DESC,m.id DESC))[1] AS last,
      (array_agg(m.application_id ORDER BY m.created_at DESC) FILTER (WHERE m.application_id IS NOT NULL))[1] AS application_id,
      (array_agg(m.profile_id ORDER BY m.created_at DESC) FILTER (WHERE m.profile_id IS NOT NULL))[1] AS profile_id,
      count(*) FILTER (WHERE m.direction='in' AND m.created_at>coalesce(s.read_at,'epoch'::timestamptz)) AS unread,
      bool_or(m.direction='in') AS received, bool_or(m.direction='out') AS sent,
      bool_or(strpos(lower(coalesce(m.subject,'')||' '||coalesce(m.body_text,'')), lower(p_q))>0) AS matches_text,
      bool_or(m.kind='contact') AS contact
    FROM scoped m LEFT JOIN public.mail_thread_state s ON s.peer_email=m.peer
    WHERE m.peer IS NOT NULL GROUP BY m.peer
  ), summaries AS (
    SELECT g.*, coalesce(p.full_name,a.full_name,g.peer) AS name, f.folder_id,
      jsonb_build_object('peer',g.peer,'name',coalesce(p.full_name,a.full_name,g.peer),'unread',g.unread,'received',g.received,'contact',g.contact,
        'application_id',g.application_id,'profile_id',g.profile_id,'tenant_id',g.last->>'tenant_id','kind',g.last->>'kind',
        'subject',g.last->>'subject','preview',g.last->>'body','last_at',g.last->>'created_at','last_direction',g.last->>'direction','last_opened',g.last->'opened') AS item
    FROM grouped g LEFT JOIN public.applications a ON a.id=g.application_id LEFT JOIN public.profiles p ON p.id=g.profile_id
      LEFT JOIN public.mail_thread_folders f ON f.peer_email=g.peer AND f.kind='all'
  ), filtered AS (
    SELECT * FROM summaries WHERE (p_filter IN ('all','trash') OR (p_filter='sent' AND sent) OR (p_filter='received' AND received))
      AND (p_folder IS NULL OR folder_id=p_folder)
      AND (p_q='' OR matches_text OR strpos(lower(name||' '||peer),lower(p_q))>0)
  ), page AS (
    SELECT * FROM filtered ORDER BY (last->>'created_at') DESC, peer LIMIT 50 OFFSET greatest(p_offset,0)
  ) SELECT jsonb_build_object('threads',coalesce((SELECT jsonb_agg(item ORDER BY (last->>'created_at') DESC,peer) FROM page),'[]'::jsonb),
    'total',(SELECT count(*) FROM filtered),'unreadTotal',(SELECT count(DISTINCT lower(coalesce(nullif(m.peer_email,''),m.from_email))) FROM public.lead_messages m
      LEFT JOIN public.mail_thread_state s ON s.peer_email=lower(coalesce(nullif(m.peer_email,''),m.from_email))
      WHERE m.deleted_at IS NULL AND m.direction='in' AND m.created_at>coalesce(s.read_at,'epoch'::timestamptz)),
    'folderCounts',coalesce((SELECT jsonb_object_agg(folder_id,n) FROM (SELECT folder_id,count(*) n FROM summaries WHERE folder_id IS NOT NULL GROUP BY folder_id) c),'{}'::jsonb)) INTO result;
  RETURN result;
END $$;

-- A batch action is atomic and always acts on the currently selected side of the trash boundary.
CREATE OR REPLACE FUNCTION public.portal_mail_action(p_peers text[], p_action text, p_trash boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Nicht autorisiert'; END IF;
  IF cardinality(p_peers) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Ungültige Auswahl'; END IF;
  IF p_action IN ('read','unread') THEN
    INSERT INTO public.mail_thread_state(peer_email,read_at,updated_at)
      SELECT DISTINCT lower(x), CASE WHEN p_action='read' THEN now() ELSE 'epoch'::timestamptz END,now() FROM unnest(p_peers) x
      ON CONFLICT(peer_email) DO UPDATE SET read_at=EXCLUDED.read_at,updated_at=EXCLUDED.updated_at;
  ELSIF p_action='trash' AND NOT p_trash THEN
    UPDATE public.lead_messages m SET deleted_at=now() WHERE m.deleted_at IS NULL
      AND lower(coalesce(nullif(m.peer_email,''),CASE WHEN m.direction='in' THEN m.from_email ELSE m.to_email END))=ANY(p_peers);
  ELSIF p_action='restore' AND p_trash THEN
    UPDATE public.lead_messages m SET deleted_at=NULL WHERE m.deleted_at IS NOT NULL
      AND lower(coalesce(nullif(m.peer_email,''),CASE WHEN m.direction='in' THEN m.from_email ELSE m.to_email END))=ANY(p_peers);
  ELSIF p_action='delete' AND p_trash THEN
    DELETE FROM public.lead_messages m WHERE m.deleted_at IS NOT NULL
      AND lower(coalesce(nullif(m.peer_email,''),CASE WHEN m.direction='in' THEN m.from_email ELSE m.to_email END))=ANY(p_peers);
  ELSE RAISE EXCEPTION 'Ungültige Aktion'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.portal_mail_threads(text,text,integer,uuid), public.portal_mail_action(text[],text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal_mail_threads(text,text,integer,uuid), public.portal_mail_action(text[],text,boolean) TO authenticated;

-- Public support projection: no tenant credentials or personal account data.
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS whatsapp_enabled boolean;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS whatsapp_greeting text;
CREATE OR REPLACE FUNCTION public.get_public_tenant_support(p_tenant uuid)
RETURNS TABLE(whatsapp_number text, whatsapp_enabled boolean, whatsapp_greeting text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT t.whatsapp_number,coalesce(t.whatsapp_enabled,t.whatsapp_number IS NOT NULL),t.whatsapp_greeting
 FROM public.tenants t WHERE t.id=p_tenant AND t.is_active=true AND t.archived_at IS NULL
$$;
REVOKE ALL ON FUNCTION public.get_public_tenant_support(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tenant_support(uuid) TO anon,authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
