CREATE TABLE public.circulars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT '',
  circular_date date NOT NULL DEFAULT CURRENT_DATE,
  file_path text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  audience text NOT NULL DEFAULT 'selected',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.circular_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  circular_id uuid NOT NULL REFERENCES public.circulars(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  person_name text NOT NULL DEFAULT '',
  person_kind text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (circular_id, user_id)
);
CREATE TABLE public.circular_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  circular_id uuid NOT NULL,
  circular_title text NOT NULL DEFAULT '',
  user_id uuid NOT NULL,
  actor_name text NOT NULL DEFAULT '',
  event text NOT NULL CHECK (event IN ('link_visit','signed','opened')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX circular_events_one_sign ON public.circular_events (circular_id, user_id) WHERE event = 'signed';
CREATE INDEX circular_events_circ ON public.circular_events (circular_id, event);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.circulars TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.circular_recipients TO authenticated;
GRANT SELECT ON public.circular_events TO authenticated;
GRANT ALL ON public.circulars, public.circular_recipients, public.circular_events TO service_role;

ALTER TABLE public.circulars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circular_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circular_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin manage circulars" ON public.circulars FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "recipient read circular" ON public.circulars FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.circular_recipients r WHERE r.circular_id = id AND r.user_id = auth.uid()));
CREATE POLICY "admin manage recipients" ON public.circular_recipients FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "own recipient row" ON public.circular_recipients FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY "read events" ON public.circular_events FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

CREATE TRIGGER circulars_updated BEFORE UPDATE ON public.circulars FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.circ_norm(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT regexp_replace(translate(btrim(coalesce(_t,'')), 'أإآةى', 'اااهي'), '\s+', ' ', 'g')
$$;

CREATE OR REPLACE FUNCTION public.circular_log(_id uuid, _event text, _typed_name text DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.circular_recipients; t text; ts timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF _event NOT IN ('link_visit','signed','opened') THEN RAISE EXCEPTION 'حدث غير صالح'; END IF;
  SELECT * INTO r FROM public.circular_recipients WHERE circular_id = _id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'لست من مستلمي هذا التعميم'; END IF;
  SELECT title INTO t FROM public.circulars WHERE id = _id;
  IF _event = 'signed' THEN
    IF public.circ_norm(_typed_name) <> public.circ_norm(r.person_name) THEN
      RAISE EXCEPTION 'الاسم المكتوب لا يطابق اسمك المسجل في المنصة';
    END IF;
    IF EXISTS (SELECT 1 FROM public.circular_events WHERE circular_id=_id AND user_id=auth.uid() AND event='signed') THEN
      RAISE EXCEPTION 'تم توقيع هذا التعميم مسبقًا';
    END IF;
  ELSIF _event = 'opened' THEN
    IF NOT EXISTS (SELECT 1 FROM public.circular_events WHERE circular_id=_id AND user_id=auth.uid() AND event='signed') THEN
      RAISE EXCEPTION 'يجب التوقيع قبل فتح الملف';
    END IF;
  END IF;
  INSERT INTO public.circular_events(circular_id, circular_title, user_id, actor_name, event)
  VALUES (_id, coalesce(t,''), auth.uid(), r.person_name, _event) RETURNING created_at INTO ts;
  RETURN ts;
END $$;
REVOKE ALL ON FUNCTION public.circular_log(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.circular_log(uuid,text,text) TO authenticated;

CREATE POLICY "admin circular files" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'circulars' AND public.has_role(auth.uid(),'admin'))
  WITH CHECK (bucket_id = 'circulars' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "signed recipient reads circular file" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'circulars' AND EXISTS (
    SELECT 1 FROM public.circulars c JOIN public.circular_events e ON e.circular_id = c.id
    WHERE c.file_path = storage.objects.name AND e.user_id = auth.uid() AND e.event = 'signed'));