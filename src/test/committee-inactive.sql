-- All fixtures and generated reminders are rolled back; no live committee is changed.
BEGIN;
DO $$
DECLARE c uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); u uuid; t date:=(now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
 SELECT p.user_id INTO u FROM public.profiles p JOIN auth.users au ON au.id=p.user_id ORDER BY p.id LIMIT 1;
 IF u IS NULL THEN RAISE EXCEPTION 'test requires an existing account'; END IF;
 INSERT INTO public.committee_cycles(id,committee_code,name,academic_year,active) VALUES(c,'test-inactive-'||c,'لجنة اختبار غير نشطة',1448,false);
 INSERT INTO public.committee_cycle_members(cycle_id,person_key,user_id,person_name,member_role) VALUES(c,'user:'||u,u,'عضو اختبار','chair');
 INSERT INTO public.committee_sessions(id,cycle_id,meeting_no,title,starts_at,status) VALUES(s,c,1,'اجتماع اختبار',(t+1)::timestamp AT TIME ZONE 'Asia/Riyadh','scheduled');
 INSERT INTO public.committee_actions(id,cycle_id,title,person_key,owner_id,owner_name,due_date) VALUES(a,c,'توصية اختبار','user:'||u,u,'عضو اختبار',t-1);
 PERFORM public.generate_committee_reminders();
 IF EXISTS(SELECT 1 FROM public.committee_reminder_notifications WHERE cycle_id=c) THEN RAISE EXCEPTION 'inactive committee received reminders'; END IF;
 UPDATE public.committee_cycles SET active=true WHERE id=c;
 PERFORM public.generate_committee_reminders();
 IF NOT EXISTS(SELECT 1 FROM public.committee_reminder_notifications WHERE cycle_id=c AND user_id=u AND kind='meeting_tomorrow') OR NOT EXISTS(SELECT 1 FROM public.committee_reminder_notifications WHERE cycle_id=c AND user_id=u AND kind='action_overdue') THEN RAISE EXCEPTION 'active control did not receive reminders'; END IF;
 RAISE NOTICE 'PASS: inactive committee excluded; active control receives meeting and action reminders';
END $$;
ROLLBACK;
