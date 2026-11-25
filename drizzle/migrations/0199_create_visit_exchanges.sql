CREATE TABLE public.visit_exchanges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  visited_teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  visit_date date NOT NULL,
  subject text NOT NULL DEFAULT '',
  grade text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  period smallint,
  lesson_topic text NOT NULL DEFAULT '',
  goal text NOT NULL DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  positives text NOT NULL DEFAULT '',
  recommendations text NOT NULL DEFAULT '',
  semester smallint NOT NULL DEFAULT 1,
  academic_year text NOT NULL DEFAULT '1448هـ',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.visit_exchanges TO authenticated;
GRANT ALL ON public.visit_exchanges TO service_role;

ALTER TABLE public.visit_exchanges ENABLE ROW LEVEL SECURITY;

CREATE POLICY visit_exchanges_select ON public.visit_exchanges FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin') OR visitor_teacher_id = ANY (my_teacher_ids()) OR visited_teacher_id = ANY (my_teacher_ids()));

CREATE POLICY visit_exchanges_insert ON public.visit_exchanges FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin') OR visitor_teacher_id = ANY (my_teacher_ids()));

CREATE POLICY visit_exchanges_update ON public.visit_exchanges FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin') OR visitor_teacher_id = ANY (my_teacher_ids()))
  WITH CHECK (has_role(auth.uid(), 'admin') OR visitor_teacher_id = ANY (my_teacher_ids()));

CREATE POLICY visit_exchanges_delete ON public.visit_exchanges FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin') OR visitor_teacher_id = ANY (my_teacher_ids()));

CREATE TRIGGER visit_exchanges_updated_at BEFORE UPDATE ON public.visit_exchanges
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();