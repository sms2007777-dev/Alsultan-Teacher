CREATE TABLE public.circular_letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  letter_no text NOT NULL DEFAULT '',
  letter_date date NOT NULL DEFAULT current_date,
  subject text NOT NULL DEFAULT '',
  recipient text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  signers text NOT NULL DEFAULT 'principal',
  deputy_name text NOT NULL DEFAULT '',
  deputy_title text NOT NULL DEFAULT 'وكيل المدرسة',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.circular_letters TO authenticated;
GRANT ALL ON public.circular_letters TO service_role;
ALTER TABLE public.circular_letters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage letters" ON public.circular_letters FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));