ALTER TABLE public.delivery_followups
  ADD COLUMN IF NOT EXISTS excluded jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE public.delivery_exclusions (
  user_id uuid PRIMARY KEY,
  name text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.delivery_exclusions TO authenticated;
GRANT ALL ON public.delivery_exclusions TO service_role;
ALTER TABLE public.delivery_exclusions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "del excl admin select" ON public.delivery_exclusions FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "del excl admin insert" ON public.delivery_exclusions FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "del excl admin delete" ON public.delivery_exclusions FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));