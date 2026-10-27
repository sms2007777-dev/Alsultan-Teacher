CREATE OR REPLACE FUNCTION public.circular_mark_signed(_id uuid, _user uuid, _on boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.circular_recipients; t text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  SELECT * INTO r FROM public.circular_recipients WHERE circular_id=_id AND user_id=_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'ليس من مستلمي التعميم'; END IF;
  IF _on THEN
    IF EXISTS (SELECT 1 FROM public.circular_events WHERE circular_id=_id AND user_id=_user AND event='signed') THEN RETURN; END IF;
    SELECT title INTO t FROM public.circulars WHERE id=_id;
    INSERT INTO public.circular_events(circular_id, circular_title, user_id, actor_name, event, signature, verify_code)
    VALUES (_id, coalesce(t,''), _user, r.person_name, 'signed', NULL, 'PAPER');
  ELSE
    DELETE FROM public.circular_events WHERE circular_id=_id AND user_id=_user AND event='signed' AND verify_code='PAPER';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.circular_mark_signed(uuid,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.circular_mark_signed(uuid,uuid,boolean) TO authenticated;