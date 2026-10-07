CREATE TABLE public.substitution_exclusions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exclusion_date date NOT NULL,
  absent_teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  period smallint NOT NULL CHECK (period BETWEEN 1 AND 12),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exclusion_date, absent_teacher_id, period)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.substitution_exclusions TO authenticated;
GRANT ALL ON public.substitution_exclusions TO service_role;

ALTER TABLE public.substitution_exclusions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage substitution exclusions"
ON public.substitution_exclusions
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE INDEX substitution_exclusions_date_idx
ON public.substitution_exclusions (exclusion_date);