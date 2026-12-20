CREATE TABLE public.platform_last_visits (user_id uuid PRIMARY KEY, visited_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.platform_last_visits TO authenticated;
GRANT ALL ON public.platform_last_visits TO service_role;
ALTER TABLE public.platform_last_visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin read latest visits" ON public.platform_last_visits FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE FUNCTION public.record_platform_visit() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_platform_member() THEN RETURN; END IF;
 INSERT INTO public.platform_last_visits(user_id, visited_at) VALUES(auth.uid(),now()) ON CONFLICT(user_id) DO UPDATE SET visited_at=EXCLUDED.visited_at WHERE platform_last_visits.visited_at < now()-interval '5 minutes';
END; $$;
REVOKE ALL ON FUNCTION public.record_platform_visit() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_platform_visit() TO authenticated;
CREATE FUNCTION public.eval_team_overview() RETURNS TABLE(user_id uuid, name text, job_title text, assigned bigint, started bigint, covered bigint, submitted bigint, approved bigint, returned bigint, overdue bigint, files bigint, last_activity timestamptz, last_entry timestamptz) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH directory AS (SELECT DISTINCT ON(d.user_id) d.user_id,d.full_name,d.job_title FROM public.platform_people_directory() d WHERE d.user_id IS NOT NULL ORDER BY d.user_id,d.full_name),
 active AS (SELECT r.* FROM public.eval_requirements r WHERE NOT r.archived),
 allocations AS (SELECT DISTINCT a.user_id,a.req_id FROM public.eval_assignees a JOIN active r ON r.id=a.req_id),
 coverage AS (SELECT DISTINCT e.req_id FROM public.eval_evidence e JOIN active r ON r.id=e.req_id WHERE NOT e.superseded),
 counts AS (SELECT a.user_id,count(*) assigned,count(*) FILTER(WHERE r.status<>'not_started') started,count(*) FILTER(WHERE c.req_id IS NOT NULL) covered,count(*) FILTER(WHERE r.status='submitted') submitted,count(*) FILTER(WHERE r.status='completed') approved,count(*) FILTER(WHERE r.status='needs_completion') returned,count(*) FILTER(WHERE r.status<>'completed' AND r.due_date<CURRENT_DATE) overdue FROM allocations a JOIN active r ON r.id=a.req_id LEFT JOIN coverage c ON c.req_id=r.id GROUP BY a.user_id),
 uploads AS (SELECT e.user_id,count(DISTINCT e.path) FILTER(WHERE NOT e.superseded) files,max(e.created_at) activity FROM public.eval_evidence e JOIN active r ON r.id=e.req_id GROUP BY e.user_id),
 events AS (SELECT e.actor_id,max(e.created_at) activity FROM public.eval_events e JOIN active r ON r.id=e.req_id GROUP BY e.actor_id)
 SELECT d.user_id,d.full_name,d.job_title,coalesce(c.assigned,0),coalesce(c.started,0),coalesce(c.covered,0),coalesce(c.submitted,0),coalesce(c.approved,0),coalesce(c.returned,0),coalesce(c.overdue,0),coalesce(f.files,0),greatest(f.activity,e.activity),greatest(v.visited_at,u.last_sign_in_at)
 FROM directory d LEFT JOIN counts c ON c.user_id=d.user_id LEFT JOIN uploads f ON f.user_id=d.user_id LEFT JOIN events e ON e.actor_id=d.user_id LEFT JOIN public.platform_last_visits v ON v.user_id=d.user_id LEFT JOIN auth.users u ON u.id=d.user_id ORDER BY d.full_name;
END; $$;
REVOKE ALL ON FUNCTION public.eval_team_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eval_team_overview() TO authenticated;