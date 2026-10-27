CREATE TABLE public.recognition_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serial bigint GENERATED ALWAYS AS IDENTITY,
  recipient_name text NOT NULL,
  teacher_id uuid,
  title text NOT NULL DEFAULT 'شهادة شكر وتقدير',
  body text NOT NULL DEFAULT '',
  design text NOT NULL DEFAULT 'royal',
  signers jsonb NOT NULL DEFAULT '[]'::jsonb,
  cert_date date NOT NULL DEFAULT CURRENT_DATE,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX recognition_certificates_serial_idx ON public.recognition_certificates(serial);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recognition_certificates TO authenticated;
GRANT ALL ON public.recognition_certificates TO service_role;
ALTER TABLE public.recognition_certificates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage certificates" ON public.recognition_certificates FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));