ALTER TABLE public.communication_contacts ADD COLUMN result_links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(result_links)='array');
COMMENT ON COLUMN public.communication_contacts.result_links IS 'Exact analysis/name/source-class links retained on an admin-confirmed student class transfer; historical grades are never moved.';
CREATE OR REPLACE FUNCTION public.save_student_directory_with_transfer(_id uuid,_expected timestamptz,_name text,_phone text,_grade text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE contact public.communication_contacts%ROWTYPE; saved jsonb; links jsonb; a public.result_analyses%ROWTYPE; old_class text; new_class text; n integer;
BEGIN
IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'إدارة الطلاب متاحة للمدير فقط'; END IF;
LOCK TABLE public.communication_contacts IN SHARE ROW EXCLUSIVE MODE;
IF _id IS NULL THEN RETURN public.save_student_directory(_id,_expected,_name,_phone,_grade); END IF;
SELECT * INTO contact FROM public.communication_contacts WHERE id=_id AND category='parent' FOR UPDATE;
IF NOT FOUND OR contact.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير سجل الطالب؛ حدّث الصفحة قبل الحفظ'; END IF;
old_class:=public.student_directory_class(contact.grade); new_class:=public.student_directory_class(_grade);
IF new_class<>old_class THEN
 IF split_part(new_class,':',1)='?' OR split_part(new_class,':',2)='*' OR NOT (EXISTS(SELECT 1 FROM public.classes c WHERE public.student_directory_class(c.grade||' '||c.section)=new_class) OR EXISTS(SELECT 1 FROM public.communication_contacts c WHERE c.category='parent' AND public.student_directory_class(c.grade)=new_class)) THEN RAISE EXCEPTION 'اختر فصلًا موجودًا ومحددًا للطالب'; END IF;
 IF EXISTS(SELECT 1 FROM public.communication_contacts c WHERE c.id<>_id AND c.category='parent' AND public.student_directory_norm(c.student_name)=public.student_directory_norm(_name) AND split_part(public.student_directory_class(c.grade),':',1)=split_part(new_class,':',1)) THEN RAISE EXCEPTION 'الاسم يطابق طالبًا آخر في الصف الجديد؛ راجع الهوية قبل النقل'; END IF;
END IF;
saved:=public.save_student_directory(_id,_expected,_name,_phone,contact.grade);
SELECT coalesce(jsonb_agg(CASE WHEN public.student_directory_norm(e->>'name')=public.student_directory_norm(contact.student_name) THEN jsonb_set(e,'{name}',to_jsonb(trim(_name))) ELSE e END),'[]') INTO links FROM jsonb_array_elements(contact.result_links) e;
IF new_class<>old_class THEN
 LOCK TABLE public.result_analyses IN SHARE ROW EXCLUSIVE MODE;
 FOR a IN SELECT * FROM public.result_analyses r WHERE split_part(public.student_directory_class(r.grade),':',1)=split_part(old_class,':',1) AND (split_part(public.student_directory_class(r.grade),':',2)='*' OR public.student_directory_class(r.grade)=old_class) FOR UPDATE LOOP
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(a.wizard->'classes','[]')) c CROSS JOIN LATERAL jsonb_array_elements(coalesce(c->'st','[]')) s WHERE public.student_directory_norm(s->>'n')=public.student_directory_norm(_name) AND (split_part(public.student_directory_class(c->>'name'),':',2)='*' OR split_part(public.student_directory_class(c->>'name'),':',2)=split_part(old_class,':',2))) OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(a.students,'[]')) s WHERE public.student_directory_norm(s->>'name')=public.student_directory_norm(_name)) THEN
   SELECT count(*) INTO n FROM public.communication_contacts c WHERE c.category='parent' AND public.student_directory_norm(c.student_name)=public.student_directory_norm(_name) AND split_part(public.student_directory_class(c.grade),':',1)=split_part(old_class,':',1);
   IF n<>1 THEN RAISE EXCEPTION 'يوجد اسم متكرر في الصف السابق؛ يلزم تأكيد الربط قبل النقل'; END IF;
   links:=links||jsonb_build_array(jsonb_build_object('analysis_id',a.id,'name',trim(_name),'grade',contact.grade));
  END IF;
 END LOOP;
END IF;
SELECT coalesce(jsonb_agg(DISTINCT e),'[]') INTO links FROM jsonb_array_elements(links) e;
UPDATE public.communication_contacts SET grade=_grade,result_links=links,updated_at=clock_timestamp() WHERE id=_id;
RETURN saved||jsonb_build_object('moved',new_class<>old_class);
END $$;
REVOKE ALL ON FUNCTION public.save_student_directory_with_transfer(uuid,timestamptz,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_student_directory_with_transfer(uuid,timestamptz,text,text,text) TO authenticated;