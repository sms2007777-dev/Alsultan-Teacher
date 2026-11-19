CREATE TABLE public.merged_class_rotations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 rotation_date date NOT NULL UNIQUE,
 academic_year text NOT NULL DEFAULT '1448',
 entries jsonb NOT NULL DEFAULT '[]'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.merged_class_rotations TO authenticated;
GRANT ALL ON public.merged_class_rotations TO service_role;
ALTER TABLE public.merged_class_rotations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin manages merged rotations" ON public.merged_class_rotations FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE FUNCTION public.validate_merged_class_rotation() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF jsonb_typeof(NEW.entries) <> 'array' THEN RAISE EXCEPTION 'Invalid rotation entries'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.entries) e WHERE jsonb_typeof(e->'classes') <> 'array' OR (e->>'period') IS NULL OR (e->>'period') !~ '^[1-9][0-9]*$') THEN RAISE EXCEPTION 'Invalid period or classes'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.entries) e GROUP BY e->>'period' HAVING count(*) > 1) THEN RAISE EXCEPTION 'Duplicate period'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.entries) e WHERE coalesce(e->>'teacher_id','') <> '' GROUP BY e->>'teacher_id' HAVING count(*) > 2) THEN RAISE EXCEPTION 'لا يمكن تكليف المعلم أكثر من مرتين في اليوم'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER validate_merged_class_rotation_t BEFORE INSERT OR UPDATE ON public.merged_class_rotations FOR EACH ROW EXECUTE FUNCTION public.validate_merged_class_rotation();