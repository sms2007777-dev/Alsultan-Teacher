CREATE TABLE public.doc_request_links (
  request_id uuid PRIMARY KEY REFERENCES public.doc_requests(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  expires_on date,
  scope text NOT NULL DEFAULT 'targets' CHECK (scope IN ('all','targets')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doc_request_links TO authenticated;
GRANT ALL ON public.doc_request_links TO service_role;
ALTER TABLE public.doc_request_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage doc links" ON public.doc_request_links FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER doc_request_links_updated BEFORE UPDATE ON public.doc_request_links FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
ALTER PUBLICATION supabase_realtime ADD TABLE public.doc_submissions;