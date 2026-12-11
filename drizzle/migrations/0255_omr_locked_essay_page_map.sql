ALTER TABLE public.omr_exams ADD COLUMN essay_page_map jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN public.omr_exams.essay_page_map IS 'Versioned locked essay page membership and top positions; absolute page indices follow MCQ pages.';
CREATE FUNCTION public.omr_build_essay_page_map(_parts jsonb,_key jsonb,_subject text,_restart boolean,_essays jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE parts jsonb; cols integer:=0; mcq integer; n integer; q jsonb; i integer:=0; local_page integer:=0; y numeric:=66; h numeric; text_count integer; caption text; points text; pages jsonb:='[]'; blocks jsonb:='[]';
BEGIN
parts:=CASE WHEN jsonb_array_length(COALESCE(_parts,'[]'))>0 THEN _parts ELSE jsonb_build_array(jsonb_build_object('answer_key',_key,'subject',_subject)) END;
FOR q IN SELECT value FROM jsonb_array_elements(parts) LOOP cols:=cols+ceil(jsonb_array_length(q->'answer_key')/20.0)::integer; END LOOP;
IF jsonb_array_length(parts)=1 AND NOT COALESCE(_restart,false) THEN mcq:=ceil(jsonb_array_length(parts->0->'answer_key')/60.0)::integer; ELSE mcq:=ceil(cols/3.0)::integer; END IF;
FOR q IN SELECT value FROM jsonb_array_elements(COALESCE(_essays,'[]')) LOOP
points:=(COALESCE((q->>'points')::numeric,0))::text; IF position('.' in points)>0 THEN points:=rtrim(rtrim(points,'0'),'.'); END IF;
caption:='س'||(q->>'number')||'. '||COALESCE(q->>'text','')||' ('||COALESCE(NULLIF(q->>'subject',''),'بدون مادة')||' · '||points||' درجة)';
SELECT COALESCE(sum(CASE WHEN ascii(ch)>65535 THEN 2 ELSE 1 END),0) INTO text_count FROM regexp_split_to_table(btrim(caption),'') AS ch;
h:=greatest(1,ceil(text_count/46.0))*5+9+greatest(1,floor(COALESCE(NULLIF((q->>'lines')::numeric,0),1)))*8+5;
IF q->'image' IS NOT NULL AND q->'image'<>'null'::jsonb THEN h:=h+least(65,166*COALESCE((q->'image'->>'height')::numeric,0)/greatest(1,COALESCE((q->'image'->>'width')::numeric,1)))+4; END IF;
IF jsonb_array_length(blocks)>0 AND y+h>276 THEN pages:=pages||jsonb_build_array(jsonb_build_object('pageIndex',mcq+local_page,'blocks',blocks)); local_page:=local_page+1; blocks:='[]'; y:=66; END IF;
blocks:=blocks||jsonb_build_array(jsonb_build_object('index',i,'y',y)); y:=y+h; i:=i+1;
END LOOP;
IF jsonb_array_length(blocks)>0 THEN pages:=pages||jsonb_build_array(jsonb_build_object('pageIndex',mcq+local_page,'blocks',blocks)); END IF;
RETURN jsonb_build_object('version',1,'mcqPageCount',mcq,'essayPages',pages);
END $$;
REVOKE ALL ON FUNCTION public.omr_build_essay_page_map(jsonb,jsonb,text,boolean,jsonb) FROM PUBLIC,anon,authenticated;
UPDATE public.omr_exams SET essay_page_map=public.omr_build_essay_page_map(parts,answer_key,subject,restart_numbering,essay_questions);
CREATE FUNCTION public.omr_set_essay_page_map() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
IF TG_OP='INSERT' THEN NEW.essay_page_map:=public.omr_build_essay_page_map(NEW.parts,NEW.answer_key,NEW.subject,NEW.restart_numbering,NEW.essay_questions);
ELSIF NOT OLD.locked THEN NEW.essay_page_map:=public.omr_build_essay_page_map(NEW.parts,NEW.answer_key,NEW.subject,NEW.restart_numbering,NEW.essay_questions); END IF; RETURN NEW; END $$;
CREATE TRIGGER omr_a_essay_page_map BEFORE INSERT OR UPDATE ON public.omr_exams FOR EACH ROW EXECUTE FUNCTION public.omr_set_essay_page_map();
CREATE OR REPLACE FUNCTION public.omr_guard_locked() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF OLD.locked AND (NEW.title,NEW.subject,NEW.grade,NEW.section,NEW.question_count,NEW.option_count,NEW.parts,NEW.answer_key,NEW.restart_numbering,NEW.essay_questions,NEW.locked,NEW.essay_page_map) IS DISTINCT FROM (OLD.title,OLD.subject,OLD.grade,OLD.section,OLD.question_count,OLD.option_count,OLD.parts,OLD.answer_key,OLD.restart_numbering,OLD.essay_questions,OLD.locked,OLD.essay_page_map) THEN RAISE EXCEPTION 'نموذج الإجابة مقفل ولا يمكن تغييره'; END IF; RETURN NEW; END $$;
CREATE FUNCTION public.omr_essay_page_scores(_essays jsonb,_blocks jsonb,_marks jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b jsonb; q jsonb; m jsonb; i integer; t integer; u integer; h boolean; st text; grade numeric; mx numeric; total numeric:=0; max_total numeric:=0; needs boolean:=false; items jsonb:='[]';
BEGIN
IF jsonb_typeof(_marks) IS DISTINCT FROM 'array' OR jsonb_typeof(_blocks) IS DISTINCT FROM 'array' OR jsonb_array_length(_blocks)=0 OR jsonb_array_length(_marks)<>jsonb_array_length(_blocks) THEN RAISE EXCEPTION 'عدد درجات المقالي غير مطابق لأسئلة الصفحة'; END IF;
FOR b IN SELECT value FROM jsonb_array_elements(_blocks) LOOP
i:=(b->>'index')::integer; q:=_essays->i;
IF q IS NULL OR (SELECT count(*) FROM jsonb_array_elements(_marks) WHERE (value->>'index')::integer=i)<>1 THEN RAISE EXCEPTION 'درجة سؤال الصفحة مفقودة أو مكررة'; END IF;
SELECT value INTO m FROM jsonb_array_elements(_marks) WHERE (value->>'index')::integer=i;
st:=m->>'state'; IF st IS NULL OR st NOT IN ('marked','blank','multiple','uncertain') THEN RAISE EXCEPTION 'حالة درجة غير صالحة'; END IF;
t:=COALESCE((m->>'tens')::integer,0); u:=COALESCE((m->>'units')::integer,0); h:=COALESCE((m->>'half')::boolean,false);
IF t NOT BETWEEN 0 AND 9 OR u NOT BETWEEN 0 AND 9 THEN RAISE EXCEPTION 'رقم الدرجة غير صالح'; END IF;
mx:=COALESCE((q->>'points')::numeric,0); grade:=CASE WHEN st='marked' THEN t*10+u+CASE WHEN h THEN 0.5 ELSE 0 END ELSE 0 END;
needs:=needs OR st<>'marked' OR grade>mx; total:=total+grade; max_total:=max_total+mx;
items:=items||jsonb_build_array(jsonb_build_object('index',i,'number',q->>'number','subject',q->>'subject','score',grade,'maximum',mx,'state',st,'tens',t,'units',u,'half',h));
END LOOP;
RETURN jsonb_build_object('items',items,'total',total,'maximum',max_total,'needs_review',needs);
END $$;
REVOKE ALL ON FUNCTION public.omr_essay_page_scores(jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.omr_save_essay_scan(_exam uuid,_student uuid,_page integer,_path text,_marks jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.omr_exams; blocks jsonb; c jsonb; result uuid;
BEGIN
IF NOT public.can_use_omr() THEN RAISE EXCEPTION 'غير مصرح'; END IF;
SELECT * INTO e FROM public.omr_exams WHERE id=_exam FOR SHARE;
IF e.id IS NULL OR NOT e.locked THEN RAISE EXCEPTION 'اقفل نموذج الإجابة قبل قراءة الأوراق'; END IF;
SELECT p->'blocks' INTO blocks FROM jsonb_array_elements(e.essay_page_map->'essayPages') p WHERE (p->>'pageIndex')::integer=_page;
IF blocks IS NULL THEN RAISE EXCEPTION 'صفحة المقالي غير مطابقة للاختبار المقفل'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.omr_roster(_exam) WHERE id=_student) THEN RAISE EXCEPTION 'الطالب غير مسجل في فصل الاختبار'; END IF;
IF _path NOT LIKE auth.uid()::text||'/'||_exam::text||'/'||_student::text||'/'||_page::text||'-%' OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='omr-sheets' AND name=_path AND owner_id=auth.uid()::text) THEN RAISE EXCEPTION 'الصورة غير محفوظة لصاحب العملية'; END IF;
c:=public.omr_essay_page_scores(e.essay_questions,blocks,_marks);
INSERT INTO public.omr_scans(exam_id,student_id,page_index,image_path,answers,scores,status,kind) VALUES(_exam,_student,_page,_path,c->'items',jsonb_build_array(jsonb_build_object('subject','المقالي','score',(c->>'total')::numeric,'maximum',(c->>'maximum')::numeric)),CASE WHEN (c->>'needs_review')::boolean THEN 'review' ELSE 'read' END,'essay') RETURNING id INTO result;
RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.omr_review_essay_scan(_scan uuid,_marks jsonb,_expected timestamptz) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.omr_scans; e public.omr_exams; blocks jsonb; c jsonb; stamp timestamptz:=clock_timestamp();
BEGIN
IF NOT public.can_use_omr() THEN RAISE EXCEPTION 'غير مصرح'; END IF;
SELECT * INTO s FROM public.omr_scans WHERE id=_scan FOR UPDATE;
IF s.id IS NULL OR s.kind<>'essay' THEN RAISE EXCEPTION 'صفحة المقالي غير موجودة'; END IF;
IF s.reviewed_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'عُدّلت الورقة من مستخدم آخر؛ حدّث الصفحة'; END IF;
SELECT * INTO e FROM public.omr_exams WHERE id=s.exam_id FOR SHARE;
SELECT p->'blocks' INTO blocks FROM jsonb_array_elements(e.essay_page_map->'essayPages') p WHERE (p->>'pageIndex')::integer=s.page_index;
IF blocks IS NULL THEN RAISE EXCEPTION 'صفحة المقالي غير مطابقة للاختبار المقفل'; END IF;
c:=public.omr_essay_page_scores(e.essay_questions,blocks,_marks);
IF (c->>'needs_review')::boolean THEN RAISE EXCEPTION 'حدد درجة صحيحة لكل سؤال في هذه الصفحة لا تتجاوز درجته العظمى؛ بقيت المراجعة محفوظة كما كانت'; END IF;
UPDATE public.omr_scans SET answers=c->'items',scores=jsonb_build_array(jsonb_build_object('subject','المقالي','score',(c->>'total')::numeric,'maximum',(c->>'maximum')::numeric)),status='reviewed',reviewed_by=auth.uid(),reviewed_at=stamp WHERE id=_scan;
RETURN stamp;
END $$;
REVOKE ALL ON FUNCTION public.omr_save_essay_scan(uuid,uuid,integer,text,jsonb),public.omr_review_essay_scan(uuid,jsonb,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.omr_save_essay_scan(uuid,uuid,integer,text,jsonb),public.omr_review_essay_scan(uuid,jsonb,timestamptz) TO authenticated;
COMMENT ON FUNCTION public.omr_essay_scores(jsonb,jsonb) IS 'Legacy whole-exam scorer; page save and review use omr_essay_page_scores instead.';