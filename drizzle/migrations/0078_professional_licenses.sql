CREATE TABLE public.professional_licenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL UNIQUE,
  is_staff boolean NOT NULL DEFAULT false,
  rank text NOT NULL DEFAULT 'practitioner' CHECK (rank IN ('practitioner','advanced','expert')),
  license_no text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professional_licenses TO authenticated;
GRANT ALL ON public.professional_licenses TO service_role;
ALTER TABLE public.professional_licenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage licenses" ON public.professional_licenses FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER professional_licenses_set_updated_at BEFORE UPDATE ON public.professional_licenses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();