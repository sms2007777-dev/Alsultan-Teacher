-- Run in a privileged test session; all fixture rows and generated reminders roll back.
BEGIN;
DO $$
DECLARE c uuid; u uuid; m record; tomorrow_id uuid := gen_random_uuid(); later_id uuid := gen_random_uuid(); missing_id uuid := gen_random_uuid(); recent_id uuid := gen_random_uuid(); cancelled_id uuid := gen_random_uuid(); soon_id uuid := gen_random_uuid(); late_id uuid := gen_random_uuid(); t date := (now() AT TIME ZONE 'Asia/Riyadh')::date; n integer;
BEGIN
 SELECT * INTO m FROM public.committee_cycle_members WHERE user_id IS NOT NULL AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id=committee_cycle_members.user_id) ORDER BY id LIMIT 1;
 c:=m.cycle_id;u:=m.user_id;
 IF c IS NULL THEN RAISE EXCEPTION 'test requires one linked member'; END IF;
 INSERT INTO public.committee_sessions(id,cycle_id,meeting_no,title,starts_at,status) VALUES
 (tomorrow_id,c,900001,'اختبار تذكير الغد',(t+1)::timestamp AT TIME ZONE 'Asia/Riyadh','scheduled'),
 (later_id,c,900002,'اختبار بعد غد',(t+2)::timestamp AT TIME ZONE 'Asia/Riyadh','scheduled'),
 (missing_id,c,900003,'اختبار المحضر بعد يومين',(t-2)::timestamp AT TIME ZONE 'Asia/Riyadh','scheduled'),
 (recent_id,c,900004,'اختبار محضر الأمس',(t-1)::timestamp AT TIME ZONE 'Asia/Riyadh','scheduled'),
 (cancelled_id,c,900005,'اختبار ملغى',(t-3)::timestamp AT TIME ZONE 'Asia/Riyadh','cancelled');
 INSERT INTO public.committee_actions(id,cycle_id,title,person_key,owner_id,owner_name,due_date) VALUES
 (soon_id,c,'اختبار التوصية القريبة',m.person_key,u,m.person_name,t+2),
 (late_id,c,'اختبار التوصية المتأخرة',m.person_key,u,m.person_name,t-1);
 PERFORM public.generate_committee_reminders();
 IF NOT EXISTS(SELECT 1 FROM public.committee_reminder_notifications WHERE user_id=u AND reminder_key='meeting:'||tomorrow_id||':tomorrow') THEN RAISE EXCEPTION 'meeting tomorrow not delivered'; END IF;
 IF EXISTS(SELECT 1 FROM public.committee_reminder_notifications WHERE reminder_key IN ('meeting:'||later_id||':tomorrow','minutes:'||recent_id||':missing','minutes:'||cancelled_id||':missing')) THEN RAISE EXCEPTION 'wrong boundary/cancelled reminder'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.committee_reminder_notifications WHERE reminder_key='minutes:'||missing_id||':missing') THEN RAISE EXCEPTION 'missing minutes not delivered'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.committee_reminder_notifications WHERE user_id=u AND reminder_key='action:'||soon_id||':due-soon') THEN RAISE EXCEPTION 'soon action not delivered'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.committee_reminder_notifications WHERE user_id=u AND reminder_key='action:'||late_id||':overdue') THEN RAISE EXCEPTION 'late action not delivered'; END IF;
 n:=public.generate_committee_reminders();
 IF n<>0 THEN RAISE EXCEPTION 'duplicate reminders created: %',n; END IF;
 IF has_function_privilege('authenticated','public.generate_committee_reminders()','EXECUTE') OR has_function_privilege('anon','public.generate_committee_reminders()','EXECUTE') THEN RAISE EXCEPTION 'users can trigger generator'; END IF;
 IF has_column_privilege('authenticated','public.committee_reminder_notifications','body','UPDATE') THEN RAISE EXCEPTION 'users can change contents'; END IF;
 RAISE NOTICE 'PASS: tomorrow, two-day minutes, cancelled/recent exclusions, soon/late actions, deduplication and privilege checks';
END $$;
ROLLBACK;
