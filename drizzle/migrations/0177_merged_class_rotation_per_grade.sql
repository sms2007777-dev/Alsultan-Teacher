ALTER TABLE public.merged_class_rotations ADD COLUMN grade text NOT NULL DEFAULT '';
COMMENT ON COLUMN public.merged_class_rotations.grade IS 'اسم الصف لجدول المداورة؛ القيمة الفارغة للجداول المختلطة القديمة';
ALTER TABLE public.merged_class_rotations DROP CONSTRAINT merged_class_rotations_rotation_date_key;
CREATE UNIQUE INDEX merged_class_rotations_date_grade_key ON public.merged_class_rotations (rotation_date, grade);
CREATE OR REPLACE FUNCTION public.validate_merged_class_rotation() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF jsonb_typeof(NEW.entries) <> 'array' THEN RAISE EXCEPTION 'Invalid rotation entries'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.entries) e WHERE jsonb_typeof(e->'classes') <> 'array' OR (e->>'period') IS NULL OR (e->>'period') !~ '^[1-9][0-9]*$') THEN RAISE EXCEPTION 'Invalid period or classes'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.entries) e GROUP BY e->>'period' HAVING count(*) > 1) THEN RAISE EXCEPTION 'Duplicate period'; END IF;
 IF EXISTS (
   SELECT 1 FROM (
     SELECT e->>'teacher_id' AS tid FROM jsonb_array_elements(NEW.entries) e
     UNION ALL
     SELECT e->>'teacher_id' AS tid FROM public.merged_class_rotations r, jsonb_array_elements(r.entries) e
     WHERE r.rotation_date = NEW.rotation_date AND r.id <> NEW.id
   ) t WHERE coalesce(t.tid,'') <> '' GROUP BY t.tid HAVING count(*) > 2
 ) THEN RAISE EXCEPTION 'لا يمكن تكليف المعلم أكثر من مرتين في اليوم'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $$;