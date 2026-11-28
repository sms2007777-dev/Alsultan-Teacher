CREATE TABLE public.communication_settings (user_id uuid PRIMARY KEY, school_name text NOT NULL DEFAULT '', signature text NOT NULL DEFAULT '', country_code text NOT NULL DEFAULT '966', allow_edit boolean NOT NULL DEFAULT true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.communication_settings TO authenticated; GRANT ALL ON public.communication_settings TO service_role;
ALTER TABLE public.communication_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY communication_settings_select ON public.communication_settings FOR SELECT TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_settings_insert ON public.communication_settings FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_settings_update ON public.communication_settings FOR UPDATE TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup())) WITH CHECK (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_settings_delete ON public.communication_settings FOR DELETE TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE TABLE public.communication_templates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, kind text NOT NULL, body text NOT NULL, UNIQUE(user_id,kind));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.communication_templates TO authenticated; GRANT ALL ON public.communication_templates TO service_role;
ALTER TABLE public.communication_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY communication_templates_select ON public.communication_templates FOR SELECT TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_templates_insert ON public.communication_templates FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_templates_update ON public.communication_templates FOR UPDATE TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup())) WITH CHECK (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_templates_delete ON public.communication_templates FOR DELETE TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE TABLE public.communication_contacts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source_key text UNIQUE, full_name text NOT NULL, phone text NOT NULL DEFAULT '', category text NOT NULL DEFAULT 'parent' CHECK(category IN ('parent','teacher','staff','other')), student_name text NOT NULL DEFAULT '', grade text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.communication_contacts TO authenticated; GRANT ALL ON public.communication_contacts TO service_role;
ALTER TABLE public.communication_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY communication_contacts_select ON public.communication_contacts FOR SELECT TO authenticated USING ((select public.can_view_daily_followup()));
CREATE POLICY communication_contacts_insert ON public.communication_contacts FOR INSERT TO authenticated WITH CHECK ((select public.can_view_daily_followup()));
CREATE POLICY communication_contacts_update ON public.communication_contacts FOR UPDATE TO authenticated USING ((select public.can_view_daily_followup())) WITH CHECK ((select public.can_view_daily_followup()));
CREATE POLICY communication_contacts_delete ON public.communication_contacts FOR DELETE TO authenticated USING ((select public.can_view_daily_followup()));
CREATE TABLE public.communication_batches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, title text NOT NULL, status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','completed')), created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX communication_batches_owner ON public.communication_batches(user_id,created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.communication_batches TO authenticated; GRANT ALL ON public.communication_batches TO service_role;
ALTER TABLE public.communication_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY communication_batches_select ON public.communication_batches FOR SELECT TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_batches_insert ON public.communication_batches FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_batches_update ON public.communication_batches FOR UPDATE TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup())) WITH CHECK (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_batches_delete ON public.communication_batches FOR DELETE TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE TABLE public.communication_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES public.communication_batches(id) ON DELETE CASCADE, user_id uuid NOT NULL, sequence integer NOT NULL, recipient_key text NOT NULL, recipient_name text NOT NULL, phone text NOT NULL, kind text NOT NULL, body text NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','opened','confirmed','skipped')), created_at timestamptz NOT NULL DEFAULT now(), opened_at timestamptz, confirmed_at timestamptz, UNIQUE(batch_id,sequence));
CREATE INDEX communication_messages_owner ON public.communication_messages(user_id,created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.communication_messages TO authenticated; GRANT ALL ON public.communication_messages TO service_role;
ALTER TABLE public.communication_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY communication_messages_select ON public.communication_messages FOR SELECT TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE POLICY communication_messages_insert ON public.communication_messages FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()) AND batch_id IN (SELECT id FROM public.communication_batches WHERE user_id=(select auth.uid())));
CREATE POLICY communication_messages_update ON public.communication_messages FOR UPDATE TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup())) WITH CHECK (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()) AND batch_id IN (SELECT id FROM public.communication_batches WHERE user_id=(select auth.uid())));
CREATE POLICY communication_messages_delete ON public.communication_messages FOR DELETE TO authenticated USING (user_id=(select auth.uid()) AND (select public.can_view_daily_followup()));
CREATE FUNCTION public.communication_directory(_offset integer DEFAULT 0) RETURNS TABLE(person_key text,full_name text,phone text,category text,student_name text,grade text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT coalesce(public.can_view_daily_followup(),false) THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 RETURN QUERY WITH people AS (
 SELECT DISTINCT ON (coalesce(s.user_id::text,nullif(s.national_id,''),s.id::text)) 'person:'||coalesce(s.user_id::text,nullif(s.national_id,''),s.id::text) k,s.full_name n,s.phone p,'staff'::text c,''::text sn,''::text g FROM public.staff s WHERE s.is_active IS NOT FALSE ORDER BY coalesce(s.user_id::text,nullif(s.national_id,''),s.id::text),s.id
 ), all_people AS (
 SELECT * FROM people UNION ALL
 SELECT 'person:'||coalesce(t.user_id::text,nullif(t.national_id,''),t.id::text),t.full_name,t.phone,'teacher','','' FROM public.teachers t WHERE NOT EXISTS(SELECT 1 FROM people p WHERE p.k='person:'||coalesce(t.user_id::text,nullif(t.national_id,''),t.id::text))
 UNION ALL SELECT 'person:'||p.user_id::text,p.display_name,''::text,'other','','' FROM public.profiles p WHERE NOT EXISTS(SELECT 1 FROM public.teachers t WHERE t.user_id=p.user_id) AND NOT EXISTS(SELECT 1 FROM public.staff s WHERE s.user_id=p.user_id)
 ), students AS (
 SELECT DISTINCT 'student:'||public.circ_norm(x->>'name')||':'||coalesce(a.grade,'')||':'||coalesce(a.section,'') k,'ولي أمر '||(x->>'name') n,''::text p,'parent'::text c,x->>'name' sn,concat_ws(' / ',a.grade,a.section) g FROM public.result_analyses a CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.students)='array' THEN a.students ELSE '[]'::jsonb END) x WHERE coalesce(btrim(x->>'name'),'')<>''
 ), sources AS (SELECT * FROM all_people UNION ALL SELECT * FROM students), rows AS (
 SELECT s.k,coalesce(c.full_name,s.n) n,coalesce(c.phone,s.p,'') p,s.c,coalesce(c.student_name,s.sn) sn,coalesce(c.grade,s.g) g FROM sources s LEFT JOIN public.communication_contacts c ON c.source_key=s.k
 UNION ALL SELECT 'contact:'||c.id::text,c.full_name,c.phone,c.category,c.student_name,c.grade FROM public.communication_contacts c WHERE c.source_key IS NULL OR NOT EXISTS(SELECT 1 FROM sources s WHERE s.k=c.source_key)
 ) SELECT r.k,r.n,r.p,r.c,r.sn,r.g FROM rows r ORDER BY r.n,r.k OFFSET greatest(0,_offset) LIMIT 500;
END; $$;
REVOKE ALL ON FUNCTION public.communication_directory(integer) FROM public,anon; GRANT EXECUTE ON FUNCTION public.communication_directory(integer) TO authenticated,service_role;
CREATE FUNCTION public.communication_create_batch(_title text,_items jsonb) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$
DECLARE b uuid; x jsonb; n integer:=0;
BEGIN
 IF NOT coalesce(public.can_view_daily_followup(),false) OR auth.uid() IS NULL THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(_items)<>'array' OR jsonb_array_length(_items)=0 OR length(_title)>200 THEN RAISE EXCEPTION 'قائمة الإرسال غير صالحة'; END IF;
 INSERT INTO public.communication_batches(user_id,title) VALUES(auth.uid(),_title) RETURNING id INTO b;
 FOR x IN SELECT value FROM jsonb_array_elements(_items) LOOP
 n:=n+1;
 IF coalesce(x->>'phone','') !~ '^[1-9][0-9]{7,14}$' OR coalesce(length(x->>'body'),0)=0 OR length(x->>'body')>20000 THEN RAISE EXCEPTION 'تحقق من الرقم ونص الرسالة'; END IF;
 INSERT INTO public.communication_messages(batch_id,user_id,sequence,recipient_key,recipient_name,phone,kind,body) VALUES(b,auth.uid(),n,x->>'key',x->>'name',x->>'phone',x->>'kind',x->>'body');
 END LOOP;
 RETURN b;
END; $$;
REVOKE ALL ON FUNCTION public.communication_create_batch(text,jsonb) FROM public,anon; GRANT EXECUTE ON FUNCTION public.communication_create_batch(text,jsonb) TO authenticated,service_role;