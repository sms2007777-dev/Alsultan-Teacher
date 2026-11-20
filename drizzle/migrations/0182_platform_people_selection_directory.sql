CREATE FUNCTION public.platform_people_directory(_category text DEFAULT NULL) RETURNS TABLE(person_key text,user_id uuid,full_name text,job_title text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR (_category IS NOT NULL AND _category=ANY(public.my_plan_categories()))) THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 WITH accounts AS (
 SELECT 'user:'||u.id::text k,u.id uid,
 coalesce((SELECT nullif(btrim(s.full_name),'') FROM public.staff s WHERE s.user_id=u.id AND s.is_active IS NOT FALSE ORDER BY s.id LIMIT 1),(SELECT nullif(btrim(t.full_name),'') FROM public.teachers t WHERE t.user_id=u.id ORDER BY t.id LIMIT 1),nullif(btrim(p.display_name),''),'مستخدم المنصة '||left(u.id::text,8)) n,
 coalesce((SELECT nullif(btrim(s.position),'') FROM public.staff s WHERE s.user_id=u.id AND s.is_active IS NOT FALSE ORDER BY s.id LIMIT 1),CASE WHEN EXISTS(SELECT 1 FROM public.teachers t WHERE t.user_id=u.id) THEN 'معلم' END,nullif(btrim(p.job_title),''),'مستخدم') j
 FROM auth.users u LEFT JOIN public.profiles p ON p.user_id=u.id
 ), unlinked AS (
 SELECT 'staff:'||s.id::text k,NULL::uuid uid,s.full_name n,coalesce(nullif(s.position,''),'إداري') j FROM public.staff s WHERE s.user_id IS NULL AND s.is_active IS NOT FALSE
 UNION ALL SELECT 'teacher:'||t.id::text,NULL::uuid,t.full_name,'معلم' FROM public.teachers t WHERE t.user_id IS NULL
 ) SELECT a.k,a.uid,a.n,a.j FROM accounts a
 UNION ALL SELECT d.k,d.uid,d.n,d.j FROM unlinked d WHERE NOT EXISTS(SELECT 1 FROM accounts a WHERE public.circ_norm(a.n)=public.circ_norm(d.n))
 ORDER BY 3;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_people_directory(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_people_directory(text) TO authenticated,service_role;