ALTER TABLE public.tt_sections
  ADD COLUMN IF NOT EXISTS homeroom_teacher_id uuid,
  ADD COLUMN IF NOT EXISTS room_id uuid,
  ADD COLUMN IF NOT EXISTS students smallint;
ALTER TABLE public.tt_rooms ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'قاعة';
ALTER TABLE public.tt_lesson_cards ADD COLUMN IF NOT EXISTS class_group_id uuid;
CREATE TABLE public.tt_class_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year_id uuid NOT NULL,
  section_id uuid NOT NULL REFERENCES public.tt_sections(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tt_class_groups_section_idx ON public.tt_class_groups(section_id);
CREATE INDEX tt_class_groups_year_idx ON public.tt_class_groups(year_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tt_class_groups TO authenticated;
GRANT ALL ON public.tt_class_groups TO service_role;
ALTER TABLE public.tt_class_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage tt_class_groups" ON public.tt_class_groups FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));