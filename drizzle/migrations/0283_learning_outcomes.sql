CREATE OR REPLACE FUNCTION public.can_manage_learning_outcomes() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT public.can_view_daily_followup() $$;
REVOKE EXECUTE ON FUNCTION public.can_manage_learning_outcomes() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_learning_outcomes() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.learning_outcome_key(_n text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT lower(translate(regexp_replace(coalesce(_n, ''), '\s+', '', 'g'), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'))
$$;

CREATE TABLE public.learning_outcome_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject text NOT NULL CHECK (btrim(subject) <> '' AND length(subject) <= 120),
  file_path text,
  file_name text,
  version integer NOT NULL DEFAULT 0,
  approved_at timestamptz,
  approved_by uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX learning_outcome_lists_subject_key ON public.learning_outcome_lists (lower(regexp_replace(btrim(subject), '\s+', ' ', 'g')));
GRANT SELECT, INSERT ON public.learning_outcome_lists TO authenticated;
GRANT ALL ON public.learning_outcome_lists TO service_role;
ALTER TABLE public.learning_outcome_lists ENABLE ROW LEVEL SECURITY;
CREATE POLICY "outcome lists read" ON public.learning_outcome_lists FOR SELECT TO authenticated
  USING ((approved_at IS NOT NULL AND (SELECT public.is_platform_member())) OR (SELECT public.can_manage_learning_outcomes()));
CREATE POLICY "outcome lists create" ON public.learning_outcome_lists FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_manage_learning_outcomes()) AND approved_at IS NULL AND approved_by IS NULL AND version = 0 AND file_path IS NULL AND file_name IS NULL);

CREATE TABLE public.learning_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.learning_outcome_lists(id) ON DELETE RESTRICT,
  number text NOT NULL,
  number_key text NOT NULL,
  text text NOT NULL,
  domain text NOT NULL DEFAULT '',
  sort integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  stopped_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, number_key)
);
GRANT SELECT ON public.learning_outcomes TO authenticated;
GRANT ALL ON public.learning_outcomes TO service_role;
ALTER TABLE public.learning_outcomes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "outcomes read" ON public.learning_outcomes FOR SELECT TO authenticated
  USING ((active AND (SELECT public.is_platform_member())) OR (SELECT public.can_manage_learning_outcomes()));

CREATE TABLE public.learning_outcome_drafts (
  list_id uuid PRIMARY KEY REFERENCES public.learning_outcome_lists(id) ON DELETE CASCADE,
  items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array'),
  file_path text,
  file_name text,
  updated_by uuid DEFAULT auth.uid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_outcome_drafts TO authenticated;
GRANT ALL ON public.learning_outcome_drafts TO service_role;
ALTER TABLE public.learning_outcome_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "outcome drafts manage" ON public.learning_outcome_drafts FOR ALL TO authenticated
  USING ((SELECT public.can_manage_learning_outcomes())) WITH CHECK ((SELECT public.can_manage_learning_outcomes()));

-- مرتبط ببيانات سابقة: أي جدول يشير إلى الناتج بمفتاح أجنبي، الآن أو لاحقًا.
CREATE OR REPLACE FUNCTION public.learning_outcome_in_use(_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; hit boolean;
BEGIN
  FOR c IN SELECT con.conrelid::regclass AS tbl, att.attname AS col
           FROM pg_constraint con JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
           WHERE con.contype = 'f' AND con.confrelid = 'public.learning_outcomes'::regclass AND array_length(con.conkey, 1) = 1 LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1)', c.tbl, c.col) INTO hit USING _id;
    IF hit THEN RETURN true; END IF;
  END LOOP;
  RETURN false;
END $$;
REVOKE EXECUTE ON FUNCTION public.learning_outcome_in_use(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.learning_outcome_in_use(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.learning_outcome_delete_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.learning_outcome_in_use(OLD.id) THEN
    RAISE EXCEPTION 'الناتج مرتبط ببيانات سابقة؛ يُوقف ولا يُحذف' USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER learning_outcome_delete_guard BEFORE DELETE ON public.learning_outcomes
  FOR EACH ROW EXECUTE FUNCTION public.learning_outcome_delete_guard();

CREATE OR REPLACE FUNCTION public.approve_learning_outcomes(_list uuid, _expected integer, _items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l record; d record; it record; o record; k text; keys text[] := '{}';
  n_add int := 0; n_chg int := 0; n_del int := 0; n_stop int := 0; n_res int := 0;
BEGIN
  IF NOT public.can_manage_learning_outcomes() THEN RAISE EXCEPTION 'الاعتماد للمدير والوكيل فقط' USING ERRCODE = '42501'; END IF;
  SELECT * INTO l FROM public.learning_outcome_lists WHERE id = _list FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'القائمة غير موجودة' USING ERRCODE = 'P0002'; END IF;
  IF l.version <> _expected THEN RAISE EXCEPTION 'تغيّرت القائمة من جهاز آخر؛ حدّث الصفحة ثم راجع الفروق' USING ERRCODE = '40001'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 1500 THEN
    RAISE EXCEPTION 'قائمة النواتج فارغة أو أكبر من المسموح' USING ERRCODE = '22023';
  END IF;
  FOR it IN SELECT ord::int AS ord, btrim(coalesce(x->>'number', '')) AS number, btrim(coalesce(x->>'text', '')) AS text, btrim(coalesce(x->>'domain', '')) AS domain
            FROM jsonb_array_elements(_items) WITH ORDINALITY t(x, ord) ORDER BY ord LOOP
    IF it.number = '' OR it.text = '' THEN RAISE EXCEPTION 'لكل ناتج رقم ونص' USING ERRCODE = '22023'; END IF;
    IF length(it.number) > 40 OR length(it.text) > 2000 OR length(it.domain) > 200 THEN RAISE EXCEPTION 'نص الناتج % أطول من المسموح', it.number USING ERRCODE = '22023'; END IF;
    k := public.learning_outcome_key(it.number);
    IF k = ANY (keys) THEN RAISE EXCEPTION 'رقم الناتج % مكرر', it.number USING ERRCODE = '22023'; END IF;
    keys := keys || k;
    SELECT * INTO o FROM public.learning_outcomes WHERE list_id = _list AND number_key = k;
    IF NOT FOUND THEN
      INSERT INTO public.learning_outcomes (list_id, number, number_key, text, domain, sort) VALUES (_list, it.number, k, it.text, it.domain, it.ord);
      n_add := n_add + 1;
    ELSE
      IF NOT o.active THEN n_res := n_res + 1;
      ELSIF o.text <> it.text OR o.domain <> it.domain THEN n_chg := n_chg + 1; END IF;
      IF NOT o.active OR o.text <> it.text OR o.domain <> it.domain OR o.number <> it.number OR o.sort <> it.ord THEN
        UPDATE public.learning_outcomes SET number = it.number, text = it.text, domain = it.domain, sort = it.ord, active = true, stopped_at = NULL, updated_at = now() WHERE id = o.id;
      END IF;
    END IF;
  END LOOP;
  FOR o IN SELECT id, active FROM public.learning_outcomes WHERE list_id = _list AND NOT (number_key = ANY (keys)) LOOP
    IF public.learning_outcome_in_use(o.id) THEN
      IF o.active THEN
        UPDATE public.learning_outcomes SET active = false, stopped_at = now(), updated_at = now() WHERE id = o.id;
        n_stop := n_stop + 1;
      END IF;
    ELSE
      DELETE FROM public.learning_outcomes WHERE id = o.id;
      IF o.active THEN n_del := n_del + 1; END IF;
    END IF;
  END LOOP;
  SELECT * INTO d FROM public.learning_outcome_drafts WHERE list_id = _list;
  UPDATE public.learning_outcome_lists SET version = version + 1, approved_at = now(), approved_by = auth.uid(), updated_at = now(),
    file_path = coalesce(d.file_path, file_path), file_name = CASE WHEN d.file_path IS NOT NULL THEN d.file_name ELSE file_name END
  WHERE id = _list;
  DELETE FROM public.learning_outcome_drafts WHERE list_id = _list;
  RETURN jsonb_build_object('added', n_add, 'changed', n_chg, 'deleted', n_del, 'stopped', n_stop, 'restored', n_res, 'version', l.version + 1);
END $$;
REVOKE EXECUTE ON FUNCTION public.approve_learning_outcomes(uuid, integer, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.approve_learning_outcomes(uuid, integer, jsonb) TO authenticated, service_role;

CREATE POLICY "learning outcomes files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'learning-outcomes' AND (SELECT public.is_platform_member()));
CREATE POLICY "learning outcomes files upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'learning-outcomes' AND (SELECT public.can_manage_learning_outcomes()));