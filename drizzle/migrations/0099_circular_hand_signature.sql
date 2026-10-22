ALTER TABLE public.circular_events ADD COLUMN IF NOT EXISTS signature text;
ALTER TABLE public.circular_events ADD COLUMN IF NOT EXISTS verify_code text;

CREATE TABLE public.user_signatures (
  user_id uuid PRIMARY KEY,
  signature text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, DELETE ON public.user_signatures TO authenticated;
GRANT ALL ON public.user_signatures TO service_role;
ALTER TABLE public.user_signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own signature read" ON public.user_signatures FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own signature delete" ON public.user_signatures FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.circular_sign(_id uuid, _signature text, _save boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.circular_recipients; t text; ts timestamptz; code text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  SELECT * INTO r FROM public.circular_recipients WHERE circular_id = _id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'لست من مستلمي هذا التعميم'; END IF;
  IF _signature IS NULL OR left(_signature, 22) <> 'data:image/png;base64,' OR length(_signature) < 1500 OR length(_signature) > 400000 THEN
    RAISE EXCEPTION 'التوقيع غير صالح، ارسم توقيعك بوضوح';
  END IF;
  IF EXISTS (SELECT 1 FROM public.circular_events WHERE circular_id=_id AND user_id=auth.uid() AND event='signed') THEN
    RAISE EXCEPTION 'تم توقيع هذا التعميم مسبقًا';
  END IF;
  SELECT title INTO t FROM public.circulars WHERE id = _id;
  code := upper(substr(md5(_id::text || auth.uid()::text || clock_timestamp()::text), 1, 6));
  INSERT INTO public.circular_events(circular_id, circular_title, user_id, actor_name, event, signature, verify_code)
  VALUES (_id, coalesce(t,''), auth.uid(), r.person_name, 'signed', _signature, code) RETURNING created_at INTO ts;
  IF _save THEN
    INSERT INTO public.user_signatures(user_id, signature) VALUES (auth.uid(), _signature)
    ON CONFLICT (user_id) DO UPDATE SET signature = EXCLUDED.signature, updated_at = now();
  END IF;
  RETURN jsonb_build_object('at', ts, 'code', code);
END $$;
REVOKE ALL ON FUNCTION public.circular_sign(uuid,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.circular_sign(uuid,text,boolean) TO authenticated;

-- typed-name signing retired: only hand signatures accepted
CREATE OR REPLACE FUNCTION public.circular_log(_id uuid, _event text, _typed_name text DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.circular_recipients; t text; ts timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF _event NOT IN ('link_visit','opened') THEN RAISE EXCEPTION 'حدث غير صالح'; END IF;
  SELECT * INTO r FROM public.circular_recipients WHERE circular_id = _id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'لست من مستلمي هذا التعميم'; END IF;
  SELECT title INTO t FROM public.circulars WHERE id = _id;
  IF _event = 'opened' AND NOT EXISTS (SELECT 1 FROM public.circular_events WHERE circular_id=_id AND user_id=auth.uid() AND event='signed') THEN
    RAISE EXCEPTION 'يجب التوقيع قبل فتح الملف';
  END IF;
  INSERT INTO public.circular_events(circular_id, circular_title, user_id, actor_name, event)
  VALUES (_id, coalesce(t,''), auth.uid(), r.person_name, _event) RETURNING created_at INTO ts;
  RETURN ts;
END $$;