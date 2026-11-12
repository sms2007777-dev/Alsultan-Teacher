CREATE TABLE public.result_session_needs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL,
 academic_year text NOT NULL DEFAULT '1448هـ',
 term text NOT NULL DEFAULT '',
 data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.result_session_needs TO authenticated;
GRANT ALL ON public.result_session_needs TO service_role;
ALTER TABLE public.result_session_needs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin session needs" ON public.result_session_needs FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER result_session_needs_updated BEFORE UPDATE ON public.result_session_needs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();