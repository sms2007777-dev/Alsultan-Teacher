CREATE TABLE public.visit_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT 'استمارة الزيارة الصفية',
  file_name text NOT NULL DEFAULT '',
  scale jsonb NOT NULL DEFAULT '[]'::jsonb,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  info_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.visit_templates TO authenticated;
GRANT ALL ON public.visit_templates TO service_role;
ALTER TABLE public.visit_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage visit templates" ON public.visit_templates FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.class_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid REFERENCES public.visit_templates(id) ON DELETE SET NULL,
  template_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  grade text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  visit_date date NOT NULL DEFAULT CURRENT_DATE,
  subject text NOT NULL DEFAULT '',
  topic text NOT NULL DEFAULT '',
  students_total integer,
  students_present integer,
  students_absent integer,
  info jsonb NOT NULL DEFAULT '{}'::jsonb,
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  total numeric NOT NULL DEFAULT 0,
  max_total numeric NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_visits TO authenticated;
GRANT ALL ON public.class_visits TO service_role;
ALTER TABLE public.class_visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage class visits" ON public.class_visits FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER class_visits_set_updated_at BEFORE UPDATE ON public.class_visits FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX class_visits_teacher_date ON public.class_visits(teacher_id, visit_date DESC);