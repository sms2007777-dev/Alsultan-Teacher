ALTER TABLE public.community_registers ADD COLUMN parent_survey_hash text, ADD COLUMN parent_survey_open boolean NOT NULL DEFAULT false, ADD COLUMN parent_survey_expires_at timestamptz;
CREATE UNIQUE INDEX community_parent_survey_hash_idx ON public.community_registers(parent_survey_hash) WHERE parent_survey_hash IS NOT NULL;
CREATE TABLE public.parent_partnership_responses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), register_id uuid NOT NULL REFERENCES public.community_registers(id) ON DELETE CASCADE, submission_id uuid NOT NULL, answers jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(register_id, submission_id));
GRANT SELECT, DELETE ON public.parent_partnership_responses TO authenticated;
GRANT ALL ON public.parent_partnership_responses TO service_role;
ALTER TABLE public.parent_partnership_responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY parent_partnership_manager_read ON public.parent_partnership_responses FOR SELECT TO authenticated USING(public.can_manage_community());
CREATE POLICY parent_partnership_manager_delete ON public.parent_partnership_responses FOR DELETE TO authenticated USING(public.can_manage_community());
CREATE OR REPLACE FUNCTION public.validate_parent_partnership() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE a jsonb := NEW.answers; k text;
BEGIN
 IF jsonb_typeof(a) IS DISTINCT FROM 'object' OR octet_length(a::text)>16000 OR (SELECT count(*) FROM jsonb_object_keys(a))<>12 THEN RAISE EXCEPTION 'إجابات غير صالحة'; END IF;
 FOREACH k IN ARRAY ARRAY['name','phone','experience','contribution','readiness','availability','format','idea'] LOOP
  IF jsonb_typeof(a->k) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'إجابة غير صالحة'; END IF;
 END LOOP;
 IF char_length(trim(a->>'name')) NOT BETWEEN 2 AND 100 OR (a->>'phone') !~ '^05[0-9]{8}$' OR char_length(trim(a->>'experience')) NOT BETWEEN 2 AND 1000 OR char_length(trim(a->>'contribution')) NOT BETWEEN 2 AND 1000 OR char_length(a->>'idea')>1500 OR a->'consent' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'أكمل الاسم والجوال والمساهمة والموافقة'; END IF;
 IF a->>'readiness' NOT IN ('ready','explore','later','unavailable') OR a->>'availability' NOT IN ('ساعة أو ساعتان عند الحاجة','مشاركة في فعالية واحدة','مشاركة دورية حسب التنسيق','أحدد الوقت بعد معرفة الفرصة') OR a->>'format' NOT IN ('حضوريًا في المدرسة','عن بُعد','بالتنسيق مع جهة عملي أو مؤسستي','أي طريقة مناسبة بعد التنسيق') THEN RAISE EXCEPTION 'اختيار غير صالح'; END IF;
 IF jsonb_typeof(a->'fields') IS DISTINCT FROM 'array' OR jsonb_typeof(a->'enablers') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'مجالات غير صالحة'; END IF;
 IF jsonb_array_length(a->'fields') NOT BETWEEN 1 AND 10 OR jsonb_array_length(a->'enablers') NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'اختر المجالات وميسرات المشاركة'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(a->'fields') x WHERE jsonb_typeof(x) IS DISTINCT FROM 'string') OR EXISTS(SELECT 1 FROM jsonb_array_elements(a->'enablers') x WHERE jsonb_typeof(x) IS DISTINCT FROM 'string') THEN RAISE EXCEPTION 'اختيار غير صالح'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(a->'fields') x WHERE x NOT IN ('التدريب ونقل الخبرات','التطوع وتنظيم الفعاليات','الصحة والسلامة','التقنية والابتكار','القراءة والثقافة','الرياضة والفنون','الخدمات والتجهيزات','الدعم العيني ورعاية البرامج','ربط المدرسة بجهات ومؤسسات','مجال آخر')) OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(a->'enablers') x WHERE x NOT IN ('وضوح الفرصة والدور المطلوب','مرونة الوقت','التنسيق المسبق','المشاركة مع فريق','لا توجد عوائق حاليًا')) THEN RAISE EXCEPTION 'اختيار غير صالح'; END IF;
 IF (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(a->'fields') x)<>jsonb_array_length(a->'fields') OR (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(a->'enablers') x)<>jsonb_array_length(a->'enablers') THEN RAISE EXCEPTION 'اختيار مكرر'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_parent_partnership_response BEFORE INSERT OR UPDATE ON public.parent_partnership_responses FOR EACH ROW EXECUTE FUNCTION public.validate_parent_partnership();
CREATE OR REPLACE FUNCTION public.parent_partnership_info(_hash text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.community_registers;
BEGIN SELECT * INTO r FROM public.community_registers WHERE parent_survey_hash=_hash AND parent_survey_open AND parent_survey_expires_at>now(); IF r.id IS NULL THEN RAISE EXCEPTION 'رابط الاستبيان مغلق أو منتهي'; END IF; RETURN jsonb_build_object('year',r.academic_year,'school',coalesce(r.settings->>'school','')); END $$;
CREATE OR REPLACE FUNCTION public.parent_partnership_submit(_hash text,_submission uuid,_answers jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r uuid; result uuid;
BEGIN
 SELECT id INTO r FROM public.community_registers WHERE parent_survey_hash=_hash AND parent_survey_open AND parent_survey_expires_at>now();
 IF r IS NULL OR _submission IS NULL THEN RAISE EXCEPTION 'رابط الاستبيان مغلق أو منتهي'; END IF;
 INSERT INTO public.parent_partnership_responses(register_id,submission_id,answers) VALUES(r,_submission,_answers) ON CONFLICT(register_id,submission_id) DO NOTHING RETURNING id INTO result;
 IF result IS NULL THEN SELECT id INTO result FROM public.parent_partnership_responses WHERE register_id=r AND submission_id=_submission; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.parent_partnership_info(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.parent_partnership_submit(text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.parent_partnership_info(text), public.parent_partnership_submit(text,uuid,jsonb) TO anon,authenticated,service_role;