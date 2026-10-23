CREATE TABLE public.eval_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, sort int NOT NULL DEFAULT 0, can_review boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.eval_role_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), role_id uuid NOT NULL REFERENCES public.eval_roles(id) ON DELETE CASCADE, user_id uuid NOT NULL, name text NOT NULL DEFAULT '', UNIQUE(role_id, user_id));
CREATE TABLE public.eval_nodes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), parent_id uuid REFERENCES public.eval_nodes(id) ON DELETE CASCADE, level text NOT NULL DEFAULT 'domain' CHECK (level IN ('domain','standard','indicator','section')), title text NOT NULL, sort int NOT NULL DEFAULT 0, archived boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.eval_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), node_id uuid REFERENCES public.eval_nodes(id) ON DELETE SET NULL, role_id uuid REFERENCES public.eval_roles(id) ON DELETE SET NULL,
  title text NOT NULL, description text NOT NULL DEFAULT '', instructions text NOT NULL DEFAULT '', accepted_evidence text NOT NULL DEFAULT '', review_notes text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'internal' CHECK (kind IN ('official','internal')), source_name text NOT NULL DEFAULT '', source_url text NOT NULL DEFAULT '', source_date date, verified_at date,
  due_date date, priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('high','medium','low')),
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','submitted','needs_completion','completed')),
  archived boolean NOT NULL DEFAULT false, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eval_official_source CHECK (kind = 'internal' OR (source_url <> '' AND source_name <> ''))
);
CREATE TABLE public.eval_assignees (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), req_id uuid NOT NULL REFERENCES public.eval_requirements(id) ON DELETE CASCADE, user_id uuid NOT NULL, name text NOT NULL DEFAULT '', is_primary boolean NOT NULL DEFAULT false, UNIQUE(req_id, user_id));
CREATE TABLE public.eval_evidence (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), req_id uuid NOT NULL REFERENCES public.eval_requirements(id) ON DELETE CASCADE, user_id uuid NOT NULL DEFAULT auth.uid(), uploader_name text NOT NULL DEFAULT '', path text NOT NULL, file_name text NOT NULL, mime text NOT NULL DEFAULT '', size bigint NOT NULL DEFAULT 0, description text NOT NULL DEFAULT '', replaces_id uuid REFERENCES public.eval_evidence(id), superseded boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.eval_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), req_id uuid, actor_id uuid DEFAULT auth.uid(), actor_email text NOT NULL DEFAULT '', action text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.eval_notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, req_id uuid, title text NOT NULL, body text NOT NULL DEFAULT '', dedupe text UNIQUE, is_read boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.eval_roles, public.eval_role_members, public.eval_nodes, public.eval_requirements, public.eval_assignees TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.eval_evidence TO authenticated;
GRANT SELECT ON public.eval_events TO authenticated;
GRANT SELECT, UPDATE ON public.eval_notifications TO authenticated;
GRANT ALL ON public.eval_roles, public.eval_role_members, public.eval_nodes, public.eval_requirements, public.eval_assignees, public.eval_evidence, public.eval_events, public.eval_notifications TO service_role;

ALTER TABLE public.eval_roles ENABLE ROW LEVEL SECURITY; ALTER TABLE public.eval_role_members ENABLE ROW LEVEL SECURITY; ALTER TABLE public.eval_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eval_requirements ENABLE ROW LEVEL SECURITY; ALTER TABLE public.eval_assignees ENABLE ROW LEVEL SECURITY; ALTER TABLE public.eval_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eval_events ENABLE ROW LEVEL SECURITY; ALTER TABLE public.eval_notifications ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.eval_is_reviewer() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM eval_role_members m JOIN eval_roles r ON r.id=m.role_id WHERE m.user_id=auth.uid() AND r.can_review) $$;
CREATE OR REPLACE FUNCTION public.eval_my_req_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(req_id),'{}') FROM eval_assignees WHERE user_id=auth.uid() $$;
GRANT EXECUTE ON FUNCTION public.eval_is_reviewer() TO authenticated; GRANT EXECUTE ON FUNCTION public.eval_my_req_ids() TO authenticated;

CREATE POLICY "eval roles read" ON public.eval_roles FOR SELECT TO authenticated USING (true);
CREATE POLICY "eval roles admin" ON public.eval_roles FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "eval members read" ON public.eval_role_members FOR SELECT TO authenticated USING (user_id=auth.uid() OR public.eval_is_reviewer());
CREATE POLICY "eval members admin" ON public.eval_role_members FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "eval nodes read" ON public.eval_nodes FOR SELECT TO authenticated USING (true);
CREATE POLICY "eval nodes admin" ON public.eval_nodes FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "eval req read" ON public.eval_requirements FOR SELECT TO authenticated USING (public.eval_is_reviewer() OR id = ANY(public.eval_my_req_ids()));
CREATE POLICY "eval req admin" ON public.eval_requirements FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "eval asg read" ON public.eval_assignees FOR SELECT TO authenticated USING (public.eval_is_reviewer() OR req_id = ANY(public.eval_my_req_ids()));
CREATE POLICY "eval asg admin" ON public.eval_assignees FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "eval ev read" ON public.eval_evidence FOR SELECT TO authenticated USING (public.eval_is_reviewer() OR user_id=auth.uid() OR req_id = ANY(public.eval_my_req_ids()));
CREATE POLICY "eval ev insert" ON public.eval_evidence FOR INSERT TO authenticated WITH CHECK (user_id=auth.uid() AND (req_id = ANY(public.eval_my_req_ids()) OR public.has_role(auth.uid(),'admin')));
CREATE POLICY "eval ev update" ON public.eval_evidence FOR UPDATE TO authenticated USING (user_id=auth.uid() OR public.has_role(auth.uid(),'admin')) WITH CHECK (user_id=auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "eval events read" ON public.eval_events FOR SELECT TO authenticated USING (public.eval_is_reviewer() OR req_id = ANY(public.eval_my_req_ids()));
CREATE POLICY "eval notif own" ON public.eval_notifications FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE POLICY "eval notif read" ON public.eval_notifications FOR UPDATE TO authenticated USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());

CREATE OR REPLACE FUNCTION public.eval_log(_req uuid, _action text, _note text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO eval_events(req_id, actor_id, actor_email, action, note) VALUES (_req, auth.uid(), coalesce((SELECT email FROM auth.users WHERE id=auth.uid()),''), _action, coalesce(_note,'')) $$;
REVOKE EXECUTE ON FUNCTION public.eval_log(uuid,text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.eval_req_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP='INSERT' THEN PERFORM eval_log(NEW.id,'إضافة المتطلب',NEW.title); RETURN NEW; END IF;
  IF TG_OP='DELETE' THEN PERFORM eval_log(OLD.id,'حذف المتطلب',OLD.title); RETURN OLD; END IF;
  NEW.updated_at := now();
  IF NEW.status IS DISTINCT FROM OLD.status THEN PERFORM eval_log(NEW.id,'تغيير الحالة',OLD.status||' ← '||NEW.status); END IF;
  IF NEW.archived AND NOT OLD.archived THEN PERFORM eval_log(NEW.id,'أرشفة',''); END IF;
  IF (NEW.title,NEW.description,NEW.instructions,NEW.accepted_evidence,NEW.kind,NEW.source_url,NEW.due_date,NEW.priority,NEW.node_id,NEW.role_id) IS DISTINCT FROM (OLD.title,OLD.description,OLD.instructions,OLD.accepted_evidence,OLD.kind,OLD.source_url,OLD.due_date,OLD.priority,OLD.node_id,OLD.role_id)
    THEN PERFORM eval_log(NEW.id,'تعديل المتطلب',''); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER eval_req_audit_t BEFORE INSERT OR UPDATE ON public.eval_requirements FOR EACH ROW EXECUTE FUNCTION public.eval_req_audit();
CREATE TRIGGER eval_req_audit_d AFTER DELETE ON public.eval_requirements FOR EACH ROW EXECUTE FUNCTION public.eval_req_audit();

CREATE OR REPLACE FUNCTION public.eval_asg_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text;
BEGIN
  IF TG_OP='INSERT' THEN
    SELECT title INTO t FROM eval_requirements WHERE id=NEW.req_id;
    PERFORM eval_log(NEW.req_id,'إسناد',NEW.name||CASE WHEN NEW.is_primary THEN ' (أساسي)' ELSE ' (مساعد)' END);
    INSERT INTO eval_notifications(user_id,req_id,title,body) VALUES (NEW.user_id,NEW.req_id,'أُسند إليك متطلب جديد',coalesce(t,''));
    RETURN NEW;
  END IF;
  PERFORM eval_log(OLD.req_id,'إلغاء إسناد',OLD.name); RETURN OLD;
END $$;
CREATE TRIGGER eval_asg_audit_t AFTER INSERT OR DELETE ON public.eval_assignees FOR EACH ROW EXECUTE FUNCTION public.eval_asg_audit();

CREATE OR REPLACE FUNCTION public.eval_ev_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.user_id := auth.uid();
    PERFORM eval_log(NEW.req_id, CASE WHEN NEW.replaces_id IS NULL THEN 'رفع شاهد' ELSE 'استبدال شاهد' END, NEW.file_name);
    IF NEW.replaces_id IS NOT NULL THEN UPDATE eval_evidence SET superseded=true WHERE id=NEW.replaces_id; END IF;
    UPDATE eval_requirements SET status='in_progress' WHERE id=NEW.req_id AND status='not_started';
  ELSE
    IF NEW.path<>OLD.path OR NEW.req_id<>OLD.req_id OR NEW.user_id<>OLD.user_id OR NEW.created_at<>OLD.created_at THEN RAISE EXCEPTION 'لا يمكن تعديل الشاهد بعد رفعه'; END IF;
    IF NEW.description<>OLD.description THEN PERFORM eval_log(NEW.req_id,'تعديل وصف شاهد',NEW.file_name); END IF;
    IF NEW.superseded AND NOT OLD.superseded AND NOT EXISTS (SELECT 1 FROM eval_evidence WHERE replaces_id=OLD.id) THEN PERFORM eval_log(NEW.req_id,'سحب شاهد',NEW.file_name); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER eval_ev_audit_t BEFORE INSERT OR UPDATE ON public.eval_evidence FOR EACH ROW EXECUTE FUNCTION public.eval_ev_audit();

-- انتقالات الحالة: الموظف يبدأ أو يرفع للمراجعة، والمراجع يعتمد أو يعيد للاستكمال
CREATE OR REPLACE FUNCTION public.eval_set_status(_id uuid, _status text, _note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r eval_requirements; rev boolean := eval_is_reviewer(); mine boolean;
BEGIN
  SELECT * INTO r FROM eval_requirements WHERE id=_id; IF NOT FOUND THEN RAISE EXCEPTION 'غير موجود'; END IF;
  mine := EXISTS (SELECT 1 FROM eval_assignees WHERE req_id=_id AND user_id=auth.uid());
  IF _status IN ('in_progress','submitted') THEN
    IF NOT (mine OR rev) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
    IF _status='submitted' AND NOT EXISTS (SELECT 1 FROM eval_evidence WHERE req_id=_id AND NOT superseded) THEN RAISE EXCEPTION 'ارفع شاهدًا واحدًا على الأقل قبل الإرسال للمراجعة'; END IF;
  ELSIF _status IN ('completed','needs_completion','not_started') THEN
    IF NOT rev THEN RAISE EXCEPTION 'الاعتماد والإعادة للمراجع فقط'; END IF;
    IF _status='needs_completion' AND coalesce(trim(_note),'')='' THEN RAISE EXCEPTION 'اكتب ملاحظة الاستكمال'; END IF;
  ELSE RAISE EXCEPTION 'حالة غير صحيحة'; END IF;
  UPDATE eval_requirements SET status=_status, review_notes=CASE WHEN _status IN ('needs_completion','completed') THEN coalesce(_note,'') ELSE review_notes END WHERE id=_id;
  IF coalesce(trim(_note),'')<>'' THEN PERFORM eval_log(_id,'ملاحظة',_note); END IF;
  IF _status IN ('needs_completion','completed') THEN
    INSERT INTO eval_notifications(user_id,req_id,title,body) SELECT user_id,_id, CASE WHEN _status='completed' THEN 'اعتُمد المتطلب' ELSE 'أُعيد المتطلب للاستكمال' END, r.title||CASE WHEN coalesce(_note,'')<>'' THEN ' — '||_note ELSE '' END FROM eval_assignees WHERE req_id=_id;
  END IF;
END $$;
GRANT EXECUTE ON FUNCTION public.eval_set_status(uuid,text,text) TO authenticated;

-- تنبيهات الاستحقاق والتأخر للمستخدم الحالي (مرة واحدة لكل متطلب)
CREATE OR REPLACE FUNCTION public.eval_due_alerts() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO eval_notifications(user_id,req_id,title,body,dedupe)
  SELECT a.user_id, r.id, CASE WHEN r.due_date < current_date THEN 'متطلب متأخر' ELSE 'اقترب موعد الاستحقاق' END, r.title||' — '||r.due_date::text,
         a.user_id::text||':'||r.id::text||':'||CASE WHEN r.due_date < current_date THEN 'late' ELSE 'soon' END
  FROM eval_requirements r JOIN eval_assignees a ON a.req_id=r.id
  WHERE a.user_id=auth.uid() AND NOT r.archived AND r.status<>'completed' AND r.due_date IS NOT NULL AND r.due_date <= current_date+3
  ON CONFLICT (dedupe) DO NOTHING $$;
GRANT EXECUTE ON FUNCTION public.eval_due_alerts() TO authenticated;

CREATE POLICY "eval files read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id='external-eval' AND (public.eval_is_reviewer() OR (storage.foldername(name))[2]=auth.uid()::text OR ((storage.foldername(name))[1])::uuid = ANY(public.eval_my_req_ids())));
CREATE POLICY "eval files insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='external-eval' AND (storage.foldername(name))[2]=auth.uid()::text AND (((storage.foldername(name))[1])::uuid = ANY(public.eval_my_req_ids()) OR public.has_role(auth.uid(),'admin')));

INSERT INTO public.eval_roles(name,sort,can_review) VALUES ('مدير المدرسة',1,true),('وكيل المدرسة',2,true),('الموجه الطلابي',3,false),('رائد النشاط الطلابي',4,false),('الموجه الصحي',5,false),('مسؤول الأمن والسلامة المدرسية',6,false),('المعلمون',7,false),('مسؤول المختبر',8,false),('مسؤول مصادر التعلم',9,false),('مسؤول الموهوبين',10,false),('مسؤول التربية الخاصة',11,false),('مسؤول النقل المدرسي',12,false),('مسؤولو اللجان والبرامج المدرسية',13,false);