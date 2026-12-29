-- Durable private inbox. A recipient can only read/mark their own reminders.
CREATE TABLE IF NOT EXISTS public.committee_reminder_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 cycle_id uuid NOT NULL REFERENCES public.committee_cycles(id) ON DELETE CASCADE,
 reminder_key text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('meeting_tomorrow','minutes_overdue','action_due_soon','action_overdue')),
 title text NOT NULL,
 body text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 UNIQUE(user_id, reminder_key)
);
CREATE INDEX IF NOT EXISTS committee_reminder_inbox_idx ON public.committee_reminder_notifications(user_id, created_at DESC);
ALTER TABLE public.committee_reminder_notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.committee_reminder_notifications TO authenticated;
GRANT ALL ON public.committee_reminder_notifications TO service_role;
DROP POLICY IF EXISTS committee_reminder_read_own ON public.committee_reminder_notifications;
CREATE POLICY committee_reminder_read_own ON public.committee_reminder_notifications FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
DROP POLICY IF EXISTS committee_reminder_mark_own ON public.committee_reminder_notifications;
CREATE POLICY committee_reminder_mark_own ON public.committee_reminder_notifications FOR UPDATE TO authenticated USING(user_id=(select auth.uid())) WITH CHECK(user_id=(select auth.uid()));
REVOKE INSERT,DELETE ON public.committee_reminder_notifications FROM authenticated;

-- Replace the earlier committee reminder generator with a single idempotent
-- implementation using the existing committee_reminder_notifications inbox.
-- All date boundaries are Asia/Riyadh calendar dates.
CREATE OR REPLACE FUNCTION public.generate_committee_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
 v_today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
 v_count integer := 0;
 v_rows integer := 0;
BEGIN
 -- One day before: linked committee members and school admins.
 INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
 SELECT DISTINCT m.user_id,s.cycle_id,'meeting:'||s.id::text||':tomorrow','meeting_tomorrow',
  'اجتماع غداً: '||s.title,'يرجى الاطلاع على موعد الاجتماع والاستعداد له.'
 FROM public.committee_sessions s
 JOIN public.committee_cycle_members m ON m.cycle_id=s.cycle_id AND m.user_id IS NOT NULL
 WHERE s.status='scheduled' AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date=v_today+1
 ON CONFLICT(user_id,reminder_key) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
 SELECT DISTINCT ur.user_id,s.cycle_id,'meeting:'||s.id::text||':tomorrow','meeting_tomorrow',
  'اجتماع غداً: '||s.title,'يرجى الاطلاع على موعد الاجتماع والاستعداد له.'
 FROM public.committee_sessions s
 CROSS JOIN public.user_roles ur
 WHERE ur.role='admin' AND s.status='scheduled'
  AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date=v_today+1
 ON CONFLICT(user_id,reminder_key) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 -- Missing minutes after two Riyadh calendar days: chair, rapporteur and admins.
 INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
 SELECT DISTINCT m.user_id,s.cycle_id,'minutes:'||s.id::text||':missing','minutes_overdue',
  'محضر اجتماع لم يُرفع: '||s.title,'مرّ يومان على الاجتماع ولم يُرفع المحضر. يرجى استكماله.'
 FROM public.committee_sessions s
 JOIN public.committee_cycle_members m ON m.cycle_id=s.cycle_id AND m.user_id IS NOT NULL
 WHERE m.member_role IN ('chair','rapporteur') AND s.status<>'cancelled'
  AND btrim(coalesce(s.minutes,''))=''
  AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date<=v_today-2
 ON CONFLICT(user_id,reminder_key) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
 SELECT DISTINCT ur.user_id,s.cycle_id,'minutes:'||s.id::text||':missing','minutes_overdue',
  'محضر اجتماع لم يُرفع: '||s.title,'مرّ يومان على الاجتماع ولم يُرفع المحضر. يرجى استكماله.'
 FROM public.committee_sessions s
 CROSS JOIN public.user_roles ur
 WHERE ur.role='admin' AND s.status<>'cancelled' AND btrim(coalesce(s.minutes,''))=''
  AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date<=v_today-2
 ON CONFLICT(user_id,reminder_key) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 -- Recommendation owner two days before due date; also notify admins for oversight.
 INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
 SELECT DISTINCT a.owner_id,a.cycle_id,'action:'||a.id::text||':due-soon','action_due_soon',
  'موعد تسليم قريب: '||a.title,'تبقّى يومان على موعد تسليم التوصية.'
 FROM public.committee_actions a
 JOIN public.committee_cycle_members m ON m.cycle_id=a.cycle_id AND m.user_id=a.owner_id
 WHERE a.owner_id IS NOT NULL AND a.status<>'done' AND a.due_date=v_today+2
 ON CONFLICT(user_id,reminder_key) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
 SELECT DISTINCT ur.user_id,a.cycle_id,'action:'||a.id::text||':due-soon','action_due_soon',
  'موعد تسليم قريب: '||a.title,'تبقّى يومان على موعد تسليم التوصية.'
 FROM public.committee_actions a CROSS JOIN public.user_roles ur
 WHERE ur.role='admin' AND a.status<>'done' AND a.due_date=v_today+2
 ON CONFLICT(user_id,reminder_key) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 -- Persistent overdue reminder, one per owner/admin and action.
 INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
 SELECT DISTINCT a.owner_id,a.cycle_id,'action:'||a.id::text||':overdue','action_overdue',
  'توصية متأخرة: '||a.title,'انتهى موعد التسليم ولم تُسجل التوصية كمكتملة.'
 FROM public.committee_actions a
 JOIN public.committee_cycle_members m ON m.cycle_id=a.cycle_id AND m.user_id=a.owner_id
 WHERE a.owner_id IS NOT NULL AND a.status<>'done' AND a.due_date<v_today
 ON CONFLICT(user_id,reminder_key) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
 SELECT DISTINCT ur.user_id,a.cycle_id,'action:'||a.id::text||':overdue','action_overdue',
  'توصية متأخرة: '||a.title,'انتهى موعد التسليم ولم تُسجل التوصية كمكتملة.'
 FROM public.committee_actions a CROSS JOIN public.user_roles ur
 WHERE ur.role='admin' AND a.status<>'done' AND a.due_date<v_today
 ON CONFLICT(user_id,reminder_key) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.generate_committee_reminders() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.generate_committee_reminders() TO service_role;

-- Keep one scheduler only. pg_cron was enabled by migration 0162.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('committee-reminders-hourly','generate-committee-reminders-daily');
  PERFORM cron.schedule('committee-reminders-hourly','0 * * * *',
   'SELECT public.generate_committee_reminders();');
 END IF;
END;
$$;
