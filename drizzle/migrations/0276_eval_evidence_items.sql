ALTER TABLE public.eval_requirements ADD COLUMN evidence_items jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.eval_evidence ADD COLUMN item_id text;
COMMENT ON COLUMN public.eval_requirements.accepted_evidence IS 'النص الأصلي للشواهد المقبولة؛ يُحفظ كما هو، والعرض والمتابعة من evidence_items';

ALTER TABLE public.eval_requirements DISABLE TRIGGER USER;
UPDATE public.eval_requirements r
SET evidence_items = (
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'title', t.l) ORDER BY t.ord), '[]'::jsonb)
  FROM (
    SELECT btrim(regexp_replace(x.l, '^\s*[-•*·▪●]+\s*', '')) AS l, x.ord
    FROM regexp_split_to_table(r.accepted_evidence, E'\r?\n') WITH ORDINALITY AS x(l, ord)
  ) t
  WHERE t.l <> ''
)
WHERE btrim(r.accepted_evidence) <> '';
ALTER TABLE public.eval_requirements ENABLE TRIGGER USER;

CREATE OR REPLACE FUNCTION public.eval_evidence_item_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _req public.eval_requirements;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.item_id IS NOT DISTINCT FROM OLD.item_id THEN RETURN NEW; END IF;
  IF NEW.item_id = '' THEN NEW.item_id := NULL; END IF;
  SELECT * INTO _req FROM public.eval_requirements WHERE id = NEW.req_id;
  IF NEW.item_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(_req.evidence_items, '[]'::jsonb)) i WHERE i->>'id' = NEW.item_id
  ) THEN
    RAISE EXCEPTION 'العنصر المختار ليس من عناصر هذا المتطلب';
  END IF;
  IF TG_OP = 'UPDATE' AND _uid IS NOT NULL AND NOT public.has_role(_uid, 'admin'::public.app_role)
     AND (_req.status = 'completed' OR _req.archived) THEN
    RAISE EXCEPTION 'لا يمكن تغيير عنصر شاهد في متطلب معتمد';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER eval_ev_b_item_guard_t BEFORE INSERT OR UPDATE OF item_id ON public.eval_evidence
FOR EACH ROW EXECUTE FUNCTION public.eval_evidence_item_guard();

CREATE OR REPLACE FUNCTION public.eval_req_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP='INSERT' THEN PERFORM eval_log(NEW.id,'إضافة المتطلب',NEW.title); RETURN NEW; END IF;
  IF TG_OP='DELETE' THEN PERFORM eval_log(OLD.id,'حذف المتطلب',OLD.title); RETURN OLD; END IF;
  NEW.updated_at := now();
  IF NEW.status IS DISTINCT FROM OLD.status THEN PERFORM eval_log(NEW.id,'تغيير الحالة',OLD.status||' ← '||NEW.status); END IF;
  IF NEW.archived AND NOT OLD.archived THEN PERFORM eval_log(NEW.id,'أرشفة',''); END IF;
  IF (NEW.title,NEW.description,NEW.instructions,NEW.accepted_evidence,NEW.evidence_items,NEW.kind,NEW.source_url,NEW.due_date,NEW.priority,NEW.node_id,NEW.role_id) IS DISTINCT FROM (OLD.title,OLD.description,OLD.instructions,OLD.accepted_evidence,OLD.evidence_items,OLD.kind,OLD.source_url,OLD.due_date,OLD.priority,OLD.node_id,OLD.role_id)
    THEN PERFORM eval_log(NEW.id,'تعديل المتطلب',''); END IF;
  RETURN NEW;
END $$;