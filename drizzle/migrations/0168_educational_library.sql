CREATE TABLE public.educational_resources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('strategy','worksheet')),
 grade smallint CHECK (grade BETWEEN 1 AND 6),
 semester smallint CHECK (semester IN (1,2)),
 file_path text NOT NULL UNIQUE,
 content_hash text NOT NULL UNIQUE,
 source_hash text NOT NULL,
 source_name text NOT NULL,
 page_count integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (kind <> 'worksheet' OR (grade IS NOT NULL AND semester IS NOT NULL))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.educational_resources TO authenticated;
GRANT ALL ON public.educational_resources TO service_role;
ALTER TABLE public.educational_resources ENABLE ROW LEVEL SECURITY;
CREATE POLICY library_read ON public.educational_resources FOR SELECT TO authenticated USING (true);
CREATE POLICY library_admin ON public.educational_resources FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX library_classification ON public.educational_resources(kind,grade,semester);
CREATE TRIGGER library_updated BEFORE UPDATE ON public.educational_resources FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE POLICY library_files_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='educational-library');
CREATE POLICY library_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='educational-library' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY library_files_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id='educational-library' AND public.has_role(auth.uid(),'admin')) WITH CHECK (bucket_id='educational-library' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY library_files_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id='educational-library' AND public.has_role(auth.uid(),'admin'));