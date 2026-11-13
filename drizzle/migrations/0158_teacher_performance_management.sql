CREATE TABLE public.teacher_performance_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  academic_year text NOT NULL DEFAULT '1448',
  period text NOT NULL CHECK (period IN ('midterm','final')),
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  element_notes jsonb NOT NULL DEFAULT '{}'::jsonb,
  strengths text NOT NULL DEFAULT '',
  improvements text NOT NULL DEFAULT '',
  feedback text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  approved_at timestamptz,
  acknowledged_at timestamptz,
  teacher_comment text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, academic_year, period)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_performance_reviews TO authenticated;
GRANT ALL ON public.teacher_performance_reviews TO service_role;
ALTER TABLE public.teacher_performance_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY tpr_admin ON public.teacher_performance_reviews FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY tpr_own_read ON public.teacher_performance_reviews FOR SELECT TO authenticated
  USING (status = 'approved' AND teacher_id = ANY (public.my_teacher_ids()));
CREATE TRIGGER tpr_updated BEFORE UPDATE ON public.teacher_performance_reviews FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.teacher_performance_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  academic_year text NOT NULL DEFAULT '1448',
  kind text NOT NULL CHECK (kind IN ('observation','action','plan')),
  element_id text NOT NULL DEFAULT '',
  note_date date NOT NULL DEFAULT current_date,
  polarity text NOT NULL DEFAULT 'positive' CHECK (polarity IN ('positive','needs')),
  title text NOT NULL DEFAULT '',
  details text NOT NULL DEFAULT '',
  due_date date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  outcome text NOT NULL DEFAULT '',
  shared boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_performance_notes TO authenticated;
GRANT ALL ON public.teacher_performance_notes TO service_role;
ALTER TABLE public.teacher_performance_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tpn_admin ON public.teacher_performance_notes FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY tpn_own_read ON public.teacher_performance_notes FOR SELECT TO authenticated
  USING (shared AND teacher_id = ANY (public.my_teacher_ids()));
CREATE TRIGGER tpn_updated BEFORE UPDATE ON public.teacher_performance_notes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX tpn_teacher_idx ON public.teacher_performance_notes(teacher_id, academic_year);

CREATE OR REPLACE FUNCTION public.acknowledge_performance_review(_id uuid, _comment text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _at timestamptz;
BEGIN
  UPDATE teacher_performance_reviews
     SET acknowledged_at = coalesce(acknowledged_at, now()), teacher_comment = left(coalesce(_comment,''), 2000)
   WHERE id = _id AND status = 'approved' AND teacher_id = ANY (public.my_teacher_ids())
   RETURNING acknowledged_at INTO _at;
  IF _at IS NULL THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN _at;
END $$;
REVOKE ALL ON FUNCTION public.acknowledge_performance_review(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_performance_review(uuid, text) TO authenticated;