ALTER TABLE public.circulars ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE POLICY "signed recipient reads circular attachments" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'circulars' AND EXISTS (
    SELECT 1 FROM public.circulars c JOIN public.circular_events e ON e.circular_id = c.id
    WHERE c.attachments @> jsonb_build_array(jsonb_build_object('path', storage.objects.name))
      AND e.user_id = auth.uid() AND e.event = 'signed'));