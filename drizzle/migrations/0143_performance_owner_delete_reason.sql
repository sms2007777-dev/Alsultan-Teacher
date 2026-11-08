CREATE OR REPLACE FUNCTION public.delete_own_performance_evidence(_id uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE e public.perf_evidence%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR nullif(btrim(_reason), '') IS NULL OR length(btrim(_reason)) > 1000 THEN
    RAISE EXCEPTION 'A deletion reason is required (1-1000 characters)';
  END IF;
  SELECT * INTO e FROM public.perf_evidence WHERE id = _id AND user_id = auth.uid() AND category IN ('principal','deputy','counselor','activity','teacher') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Evidence unavailable or not owned'; END IF;
  INSERT INTO public.perf_log(user_id, action, detail) VALUES (auth.uid(), 'delete', jsonb_build_object('evidence_id',e.id,'category',e.category,'item_no',e.item_no,'name',e.name,'reason',btrim(_reason))::text);
  DELETE FROM public.perf_evidence WHERE id=e.id AND user_id=auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.delete_own_performance_evidence(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_own_performance_evidence(uuid,text) TO authenticated;