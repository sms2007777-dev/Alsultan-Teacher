CREATE INDEX IF NOT EXISTS eval_evidence_path_idx ON public.eval_evidence (path);

CREATE OR REPLACE FUNCTION public.eval_evidence_link_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RETURN NEW; END IF;
  IF split_part(NEW.path, '/', 2) <> _uid::text THEN
    RAISE EXCEPTION 'لا يمكن حفظ شاهد من ملف لم ترفعه';
  END IF;
  IF split_part(NEW.path, '/', 1) <> NEW.req_id::text THEN
    IF NEW.replaces_id IS NOT NULL THEN
      RAISE EXCEPTION 'الاستبدال يخص المتطلب نفسه فقط';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM eval_assignees a WHERE a.req_id = NEW.req_id AND a.user_id = _uid) THEN
      RAISE EXCEPTION 'يُربط الشاهد بالمتطلبات المسندة إليك فقط';
    END IF;
    IF EXISTS (SELECT 1 FROM eval_requirements r WHERE r.id = NEW.req_id AND (r.status = 'completed' OR r.archived)) THEN
      RAISE EXCEPTION 'لا يمكن ربط شاهد بمتطلب معتمد';
    END IF;
    IF NOT (has_role(_uid, 'admin'::app_role)
            OR EXISTS (SELECT 1 FROM eval_assignees a WHERE a.req_id::text = split_part(NEW.path, '/', 1) AND a.user_id = _uid)) THEN
      RAISE EXCEPTION 'لا يمكن ربط شاهد من متطلب غير مسند إليك';
    END IF;
    IF EXISTS (SELECT 1 FROM eval_evidence e WHERE e.req_id = NEW.req_id AND e.path = NEW.path AND NOT e.superseded) THEN
      RAISE EXCEPTION 'الشاهد مرتبط بهذا المتطلب من قبل';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS eval_ev_a_link_guard_t ON public.eval_evidence;
CREATE TRIGGER eval_ev_a_link_guard_t BEFORE INSERT ON public.eval_evidence
FOR EACH ROW EXECUTE FUNCTION public.eval_evidence_link_guard();

CREATE POLICY "eval files read linked" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'external-eval'
  AND (storage.foldername(name))[2] = (auth.uid())::text
  AND EXISTS (
    SELECT 1 FROM public.eval_evidence e
    WHERE e.path = name AND e.user_id = auth.uid() AND e.req_id = ANY (public.eval_my_req_ids())
  )
);