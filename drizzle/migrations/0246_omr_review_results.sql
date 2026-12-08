ALTER TABLE public.omr_scans ADD COLUMN IF NOT EXISTS reviewed_by uuid, ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

CREATE OR REPLACE FUNCTION public.omr_review_scan(_scan uuid, _answers jsonb, _expected timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.omr_scans; e public.omr_exams; parts jsonb; p jsonb; k jsonb; a jsonb; n integer; i integer; pi integer:=0; col integer:=0; expected integer:=0; section_score numeric; max_score numeric; chosen integer; st text; new_scores jsonb:='[]'; stamp timestamptz:=clock_timestamp();
BEGIN
IF NOT public.can_use_omr() THEN RAISE EXCEPTION 'غير مصرح'; END IF;
SELECT * INTO s FROM public.omr_scans WHERE id=_scan FOR UPDATE;
IF s.id IS NULL THEN RAISE EXCEPTION 'الورقة غير موجودة'; END IF;
IF s.reviewed_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'عُدّلت الورقة من مستخدم آخر؛ حدّث الصفحة'; END IF;
SELECT * INTO e FROM public.omr_exams WHERE id=s.exam_id;
IF jsonb_typeof(_answers)<>'array' OR jsonb_array_length(_answers)>60 THEN RAISE EXCEPTION 'إجابات غير صالحة'; END IF;
parts:=CASE WHEN jsonb_array_length(e.parts)>0 THEN e.parts ELSE jsonb_build_array(jsonb_build_object('subject',e.subject,'answer_key',e.answer_key,'question_count',e.question_count)) END;
FOR p IN SELECT value FROM jsonb_array_elements(parts) LOOP
section_score:=0; max_score:=0; n:=jsonb_array_length(p->'answer_key');
FOR i IN 0..n-1 LOOP
IF (col+i/20)/3=s.page_index THEN
expected:=expected+1; k:=p->'answer_key'->i;
IF (SELECT count(*) FROM jsonb_array_elements(_answers) WHERE (value->>'partIndex')::integer=pi AND (value->>'localIndex')::integer=i)<>1 THEN RAISE EXCEPTION 'إجابة مفقودة أو مكررة'; END IF;
SELECT value INTO a FROM jsonb_array_elements(_answers) WHERE (value->>'partIndex')::integer=pi AND (value->>'localIndex')::integer=i;
st:=a->>'state'; chosen:=(a->>'answer')::integer;
IF st IS NULL OR st NOT IN ('marked','blank') OR (st='marked' AND (chosen IS NULL OR chosen<0 OR chosen>=e.option_count)) OR (st='blank' AND chosen IS NOT NULL) THEN RAISE EXCEPTION 'حدد إجابة أو اتركها فارغة لكل سؤال'; END IF;
IF st='marked' AND chosen=(k->>'answer')::integer THEN section_score:=section_score+(k->>'points')::numeric; END IF;
max_score:=max_score+(k->>'points')::numeric;
END IF;
END LOOP;
new_scores:=new_scores||jsonb_build_array(jsonb_build_object('subject',p->>'subject','score',section_score,'maximum',max_score));
col:=col+ceil(n/20.0)::integer; pi:=pi+1;
END LOOP;
IF expected<>jsonb_array_length(_answers) THEN RAISE EXCEPTION 'عدد الإجابات غير مطابق للصفحة'; END IF;
UPDATE public.omr_scans SET answers=_answers, scores=new_scores, status='reviewed', reviewed_by=auth.uid(), reviewed_at=stamp WHERE id=_scan;
RETURN stamp;
END $$;

CREATE OR REPLACE FUNCTION public.omr_delete_scan(_scan uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE path text;
BEGIN
IF NOT public.can_use_omr() THEN RAISE EXCEPTION 'غير مصرح'; END IF;
DELETE FROM public.omr_scans WHERE id=_scan RETURNING image_path INTO path;
IF path IS NULL THEN RAISE EXCEPTION 'الورقة غير موجودة'; END IF;
RETURN path;
END $$;

REVOKE ALL ON FUNCTION public.omr_review_scan(uuid, jsonb, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.omr_delete_scan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.omr_review_scan(uuid, jsonb, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.omr_delete_scan(uuid) TO authenticated;