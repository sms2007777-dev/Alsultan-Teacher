ALTER TABLE public.tt_subjects
 ADD COLUMN concurrent_capacity integer CHECK (concurrent_capacity IS NULL OR concurrent_capacity BETWEEN 1 AND 100),
 ADD COLUMN shared_daily_limit integer CHECK (shared_daily_limit IS NULL OR shared_daily_limit BETWEEN 0 AND 100),
 ADD COLUMN shared_day_limits jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(shared_day_limits) = 'object');
COMMENT ON COLUMN public.tt_subjects.concurrent_capacity IS 'الحد الإلزامي للفصول المتزامنة لهذه المادة، مستقل عن القاعة';
COMMENT ON COLUMN public.tt_subjects.shared_daily_limit IS 'أقصى عدد خانات يومية فيها فصلان مختلفان أو أكثر بهذه المادة';
COMMENT ON COLUMN public.tt_subjects.shared_day_limits IS 'حدود يومية مخصصة بحسب day_index؛ القيمة صفر تمنع الاشتراك';
DO $$
DECLARE definition text; old_insert text := 'INSERT INTO tt_subjects(id,year_id,name,color) SELECT m.n,y,name,color FROM tt_subjects s JOIN tt_map m ON m.o=s.id;';
BEGIN
 definition := pg_get_functiondef('public.tt_copy_year(uuid,text)'::regprocedure);
 IF position(old_insert in definition) = 0 THEN RAISE EXCEPTION 'لم يتم العثور على عبارة نسخ المواد المتوقعة'; END IF;
 definition := replace(definition, old_insert, 'INSERT INTO tt_subjects(id,year_id,name,color,concurrent_capacity,shared_daily_limit,shared_day_limits) SELECT m.n,y,name,color,concurrent_capacity,shared_daily_limit,shared_day_limits FROM tt_subjects s JOIN tt_map m ON m.o=s.id;');
 EXECUTE definition;
END $$;