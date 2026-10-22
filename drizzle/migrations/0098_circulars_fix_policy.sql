DROP POLICY "recipient read circular" ON public.circulars;
CREATE POLICY "recipient read circular" ON public.circulars FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.circular_recipients r WHERE r.circular_id = circulars.id AND r.user_id = auth.uid()));