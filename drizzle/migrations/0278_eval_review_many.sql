CREATE OR REPLACE FUNCTION public.eval_review_many(_ids uuid[], _status text, _note text DEFAULT '')
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _id uuid; _n integer := 0; _cur text; _arch boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.eval_can_approve() THEN
    RAISE EXCEPTION 'المراجعة الجماعية متاحة لصاحب الاعتماد فقط' USING ERRCODE = '42501';
  END IF;
  IF _status NOT IN ('completed','needs_completion') THEN RAISE EXCEPTION 'حالة غير صحيحة'; END IF;
  IF _status = 'needs_completion' AND coalesce(trim(_note),'') = '' THEN RAISE EXCEPTION 'اكتب ملاحظة الاستكمال'; END IF;
  IF _ids IS NULL OR cardinality(_ids) = 0 THEN RAISE EXCEPTION 'اختر متطلبًا واحدًا على الأقل'; END IF;
  IF cardinality(_ids) > 200 THEN RAISE EXCEPTION 'عدد المتطلبات المحددة كبير'; END IF;
  FOR _id IN SELECT DISTINCT x FROM unnest(_ids) AS x ORDER BY x LOOP
    SELECT status, archived INTO _cur, _arch FROM public.eval_requirements WHERE id = _id FOR UPDATE;
    IF NOT FOUND OR _arch OR _cur <> 'submitted' THEN
      RAISE EXCEPTION 'تغيّرت حالة بعض المتطلبات المحددة؛ لم يُحفظ شيء. حدّث الصفحة ثم أعد المحاولة' USING ERRCODE = '40001';
    END IF;
    PERFORM public.eval_set_status(_id, _status, coalesce(trim(_note),''));
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.eval_review_many(uuid[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eval_review_many(uuid[], text, text) TO authenticated;