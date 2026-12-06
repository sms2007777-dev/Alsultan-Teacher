ALTER TABLE public.tt_fairness_settings
  ADD COLUMN max_late_weekly integer NULL,
  ADD COLUMN max_late_consecutive integer NULL,
  ADD COLUMN max_gaps integer NULL,
  ADD COLUMN min_attendance_days integer NULL;

ALTER TABLE public.tt_fairness_settings
  ADD CONSTRAINT tt_fairness_late_weekly_check CHECK (max_late_weekly IS NULL OR max_late_weekly >= 0),
  ADD CONSTRAINT tt_fairness_late_consecutive_check CHECK (max_late_consecutive IS NULL OR max_late_consecutive >= 0),
  ADD CONSTRAINT tt_fairness_gaps_check CHECK (max_gaps IS NULL OR max_gaps >= 0),
  ADD CONSTRAINT tt_fairness_attendance_days_check CHECK (min_attendance_days IS NULL OR min_attendance_days >= 0);

COMMENT ON COLUMN public.tt_fairness_settings.max_late_weekly IS 'أقصى مجموع لحصتي السادسة والسابعة أسبوعيًا؛ فارغ حتى يحدده المدير';
COMMENT ON COLUMN public.tt_fairness_settings.max_late_consecutive IS 'أقصى حصص متأخرة متتالية؛ فارغ حتى يحدده المدير';
COMMENT ON COLUMN public.tt_fairness_settings.max_gaps IS 'أقصى حصص فارغة للمعلم أسبوعيًا؛ فارغ حتى يحدده المدير';
COMMENT ON COLUMN public.tt_fairness_settings.min_attendance_days IS 'أقل أيام حضور للمعلم أسبوعيًا؛ فارغ حتى يحدده المدير';

CREATE OR REPLACE FUNCTION public.tt_copy_year(_src uuid, _name text) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE y uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 INSERT INTO tt_academic_years(name, source_year_id) VALUES (_name, _src) RETURNING id INTO y;
 CREATE TEMP TABLE IF NOT EXISTS tt_map(o uuid PRIMARY KEY, n uuid NOT NULL) ON COMMIT DROP; DELETE FROM tt_map WHERE o IS NOT NULL;
 INSERT INTO tt_map SELECT id, gen_random_uuid() FROM tt_stages WHERE year_id=_src;
 INSERT INTO tt_map SELECT id, gen_random_uuid() FROM tt_subjects WHERE year_id=_src;
 INSERT INTO tt_map SELECT id, gen_random_uuid() FROM tt_grades WHERE year_id=_src;
 INSERT INTO tt_map SELECT id, gen_random_uuid() FROM tt_sections WHERE year_id=_src;
 INSERT INTO tt_map SELECT id, gen_random_uuid() FROM tt_rooms WHERE year_id=_src;
 INSERT INTO tt_map SELECT id, gen_random_uuid() FROM tt_teachers WHERE year_id=_src;
 INSERT INTO tt_map SELECT id, gen_random_uuid() FROM tt_lesson_cards WHERE year_id=_src;
 INSERT INTO tt_stages(id,year_id,name,sort) SELECT m.n,y,name,sort FROM tt_stages s JOIN tt_map m ON m.o=s.id;
 INSERT INTO tt_days(year_id,day_index,name,active) SELECT y,day_index,name,active FROM tt_days WHERE year_id=_src;
 INSERT INTO tt_periods(year_id,period_no,start_time,end_time,name,kind,sort,stage_id) SELECT y,period_no,start_time,end_time,name,kind,sort,(SELECT n FROM tt_map WHERE o=p.stage_id) FROM tt_periods p WHERE year_id=_src;
 INSERT INTO tt_subjects(id,year_id,name,color) SELECT m.n,y,name,color FROM tt_subjects s JOIN tt_map m ON m.o=s.id;
 INSERT INTO tt_grades(id,year_id,stage_id,name,sort) SELECT m.n,y,(SELECT n FROM tt_map WHERE o=g.stage_id),name,sort FROM tt_grades g JOIN tt_map m ON m.o=g.id;
 INSERT INTO tt_subject_quotas(year_id,subject_id,grade_id,weekly) SELECT y,(SELECT n FROM tt_map WHERE o=q.subject_id),(SELECT n FROM tt_map WHERE o=q.grade_id),weekly FROM tt_subject_quotas q WHERE year_id=_src;
 INSERT INTO tt_sections(id,year_id,grade_id,name) SELECT m.n,y,(SELECT n FROM tt_map WHERE o=s.grade_id),name FROM tt_sections s JOIN tt_map m ON m.o=s.id;
 INSERT INTO tt_section_groups(year_id,name,section_ids) SELECT y,name,ARRAY(SELECT n FROM tt_map WHERE o=ANY(g.section_ids)) FROM tt_section_groups g WHERE year_id=_src;
 INSERT INTO tt_rooms(id,year_id,name,capacity) SELECT m.n,y,name,capacity FROM tt_rooms r JOIN tt_map m ON m.o=r.id;
 INSERT INTO tt_teachers(id,year_id,teacher_id,full_name,specialization,max_load) SELECT m.n,y,teacher_id,full_name,specialization,max_load FROM tt_teachers t JOIN tt_map m ON m.o=t.id;
 INSERT INTO tt_teacher_availability(year_id,tt_teacher_id,day,period) SELECT y,(SELECT n FROM tt_map WHERE o=a.tt_teacher_id),day,period FROM tt_teacher_availability a WHERE year_id=_src;
 INSERT INTO tt_teacher_roles(year_id,tt_teacher_id,role,reduction) SELECT y,(SELECT n FROM tt_map WHERE o=r.tt_teacher_id),role,reduction FROM tt_teacher_roles r WHERE year_id=_src;
 INSERT INTO tt_lesson_cards(id,year_id,subject_id,section_id,tt_teacher_id,room_id,weekly) SELECT m.n,y,(SELECT n FROM tt_map WHERE o=c.subject_id),(SELECT n FROM tt_map WHERE o=c.section_id),(SELECT n FROM tt_map WHERE o=c.tt_teacher_id),(SELECT n FROM tt_map WHERE o=c.room_id),weekly FROM tt_lesson_cards c JOIN tt_map m ON m.o=c.id;
 INSERT INTO tt_card_relations(year_id,card_a,card_b,kind,name,card_ids,strength,weight,min_gap,room_id,capacity)
 SELECT y,(SELECT n FROM tt_map WHERE o=r.card_a),(SELECT n FROM tt_map WHERE o=r.card_b),r.kind,r.name,ARRAY(SELECT n FROM tt_map WHERE o=ANY(r.card_ids)),r.strength,r.weight,r.min_gap,(SELECT n FROM tt_map WHERE o=r.room_id),r.capacity FROM tt_card_relations r WHERE r.year_id=_src;
 INSERT INTO tt_fairness_settings(year_id,max_daily,max_consecutive,spread_subjects,generation_weights,max_late_weekly,max_late_consecutive,max_gaps,min_attendance_days)
 SELECT y,max_daily,max_consecutive,spread_subjects,generation_weights,max_late_weekly,max_late_consecutive,max_gaps,min_attendance_days FROM tt_fairness_settings WHERE year_id=_src;
 RETURN y;
END $$;
REVOKE ALL ON FUNCTION public.tt_copy_year(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tt_copy_year(uuid,text) TO authenticated, service_role;