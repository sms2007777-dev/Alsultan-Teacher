-- لجان إضافية يدوية إلى جانب اللجان الست الرسمية
CREATE TABLE public.custom_committees (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  brief text not null default ''::text,
  created_at timestamptz not null default now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.custom_committees TO authenticated;
GRANT ALL ON public.custom_committees TO service_role;
ALTER TABLE public.custom_committees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage custom committees"
  ON public.custom_committees
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));