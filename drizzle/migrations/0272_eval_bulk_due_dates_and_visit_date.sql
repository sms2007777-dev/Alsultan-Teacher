ALTER TABLE public.eval_requirements ADD COLUMN due_manual boolean NOT NULL DEFAULT false;
UPDATE public.eval_requirements SET due_manual = true WHERE due_date IS NOT NULL;

CREATE OR REPLACE FUNCTION public.eval_due_manual_mark()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.due_manual := NEW.due_date IS NOT NULL;
  ELSIF NEW.due_date IS DISTINCT FROM OLD.due_date THEN
    IF coalesce(current_setting('app.eval_bulk_due', true), '') = '1' THEN
      NEW.due_manual := OLD.due_manual;
    ELSE
      NEW.due_manual := NEW.due_date IS NOT NULL;
    END IF;
  ELSE
    NEW.due_manual := OLD.due_manual;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER eval_due_manual_t BEFORE INSERT OR UPDATE ON public.eval_requirements
FOR EACH ROW EXECUTE FUNCTION public.eval_due_manual_mark();

CREATE OR REPLACE FUNCTION public.eval_set_due_dates(_ids uuid[], _date date, _manual_ids uuid[] DEFAULT '{}')
RETURNS integer LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE n integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'تحديد المواعيد متاح للمدير فقط' USING ERRCODE = '42501';
  END IF;
  IF _date IS NULL THEN RAISE EXCEPTION 'الموعد مطلوب' USING ERRCODE = '22023'; END IF;
  PERFORM set_config('app.eval_bulk_due', '1', true);
  UPDATE public.eval_requirements r SET due_date = _date
   WHERE r.id = ANY(coalesce(_ids, '{}'::uuid[])) AND NOT r.archived
     AND r.due_date IS DISTINCT FROM _date
     AND (NOT r.due_manual OR r.id = ANY(coalesce(_manual_ids, '{}'::uuid[])));
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.eval_bulk_due', '', true);
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.eval_set_due_dates(uuid[], date, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.eval_set_due_dates(uuid[], date, uuid[]) TO authenticated, service_role;

CREATE TABLE public.eval_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  visit_date date,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.eval_settings (id) VALUES (true);
GRANT SELECT, UPDATE ON public.eval_settings TO authenticated;
GRANT ALL ON public.eval_settings TO service_role;
ALTER TABLE public.eval_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "eval settings read" ON public.eval_settings FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'teacher')) OR (select public.has_role((select auth.uid()), 'staff')));
CREATE POLICY "eval settings admin update" ON public.eval_settings FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.eval_due_alerts()
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  INSERT INTO eval_notifications(user_id,req_id,title,body,dedupe)
  SELECT a.user_id, r.id, CASE WHEN r.due_date < current_date THEN 'متطلب متأخر' ELSE 'اقترب موعد الاستحقاق' END, r.title||' — '||r.due_date::text,
         a.user_id::text||':'||r.id::text||':'||CASE WHEN r.due_date < current_date THEN 'late' ELSE 'soon' END||':'||r.due_date::text
  FROM eval_requirements r JOIN eval_assignees a ON a.req_id=r.id
  WHERE a.user_id=auth.uid() AND NOT r.archived AND r.status<>'completed' AND r.due_date IS NOT NULL AND r.due_date <= current_date+3
  ON CONFLICT (dedupe) DO NOTHING $function$;