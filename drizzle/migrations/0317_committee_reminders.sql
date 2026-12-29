CREATE TABLE public.committee_reminders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 event_type text NOT NULL CHECK (event_type IN ('meeting_tomorrow','minutes_missing','action_due_soon','action_overdue')),
 event_id uuid NOT NULL,
 due_on date NOT NULL,
 title text NOT NULL,
 body text NOT NULL DEFAULT '',
 cycle_id uuid NOT NULL REFERENCES public.committee_cycles(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 UNIQUE(user_id,event_type,event_id,due_on)
);
CREATE INDEX committee_reminders_inbox ON public.committee_reminders(user_id,created_at DESC);
GRANT SELECT,UPDATE ON public.committee_reminders TO authenticated;
GRANT ALL ON public.committee_reminders TO service_role;
ALTER TABLE public.committee_reminders ENABLE ROW LEVEL SECURITY;
CREATE POLICY committee_reminders_read_own ON public.committee_reminders FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
CREATE POLICY committee_reminders_mark_own ON public.committee_reminders FOR UPDATE TO authenticated USING(user_id=(select auth.uid())) WITH CHECK(user_id=(select auth.uid()));
REVOKE INSERT,DELETE ON public.committee_reminders FROM authenticated;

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
 -- Upcoming meeting: one reminder on the Riyadh calendar day before, to linked members and admins.
 WITH recipients AS (
  SELECT s.id event_id,s.cycle_id,s.title,'meeting_tomorrow'::text event_type,
   (v_today+1) due_on,m.user_id
  FROM public.committee_sessions s
  JOIN public.committee_cycle_members m ON m.cycle_id=s.cycle_id AND m.user_id IS NOT NULL
  WHERE s.status='scheduled' AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date=v_today+1
  UNION
  SELECT s.id,s.cycle_id,s.title,'meeting_tomorrow',(v_today+1),ur.user_id
  FROM public.committee_sessions s
  CROSS JOIN public.user_roles ur
  WHERE ur.role='admin' AND s.status='scheduled' AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date=v_today+1
 )
 INSERT INTO public.committee_reminders(user_id,event_type,event_id,due_on,cycle_id,title,body)
 SELECT user_id,event_type,event_id,due_on,cycle_id,'اجتماع غداً: '||title,'يرجى الاطلاع على موعد الاجتماع والاستعداد له.'
 FROM recipients
 ON CONFLICT(user_id,event_type,event_id,due_on) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 -- Missing minutes: once two Riyadh calendar days have passed; chair, rapporteur and admins only.
 WITH recipients AS (
  SELECT s.id event_id,s.cycle_id,s.title,m.user_id
  FROM public.committee_sessions s
  JOIN public.committee_cycle_members m ON m.cycle_id=s.cycle_id AND m.user_id IS NOT NULL AND m.member_role IN ('chair','rapporteur')
  WHERE s.status<>'cancelled' AND btrim(coalesce(s.minutes,''))=''
    AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date<=v_today-2
  UNION
  SELECT s.id,s.cycle_id,s.title,ur.user_id
  FROM public.committee_sessions s CROSS JOIN public.user_roles ur
  WHERE ur.role='admin' AND s.status<>'cancelled' AND btrim(coalesce(s.minutes,''))=''
    AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date<=v_today-2
 )
 INSERT INTO public.committee_reminders(user_id,event_type,event_id,due_on,cycle_id,title,body)
 SELECT user_id,'minutes_missing',event_id,(SELECT (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date + 2 FROM public.committee_sessions s WHERE s.id=event_id),cycle_id,'محضر اجتماع لم يُرفع: '||title,'مرّ يومان على الاجتماع ولم يُرفع المحضر. يرجى استكماله.'
 FROM recipients
 ON CONFLICT(user_id,event_type,event_id,due_on) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 -- Recommendation owner: two days before due date. Admins also receive oversight reminders.
 WITH recipients AS (
  SELECT a.id event_id,a.cycle_id,a.title,a.due_date,m.user_id
  FROM public.committee_actions a
  JOIN public.committee_cycle_members m ON m.cycle_id=a.cycle_id AND m.user_id=a.owner_id
  WHERE a.owner_id IS NOT NULL AND a.status<>'done' AND a.due_date=v_today+2
  UNION
  SELECT a.id,a.cycle_id,a.title,a.due_date,ur.user_id
  FROM public.committee_actions a CROSS JOIN public.user_roles ur
  WHERE ur.role='admin' AND a.status<>'done' AND a.due_date=v_today+2
 )
 INSERT INTO public.committee_reminders(user_id,event_type,event_id,due_on,cycle_id,title,body)
 SELECT user_id,'action_due_soon',event_id,due_date,cycle_id,'موعد تسليم قريب: '||title,'تبقّى يومان على موعد تسليم التوصية.'
 FROM recipients
 ON CONFLICT(user_id,event_type,event_id,due_on) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;

 -- Overdue recommendation: one reminder per recipient/action/due date, never one on every dashboard visit.
 WITH recipients AS (
  SELECT a.id event_id,a.cycle_id,a.title,a.due_date,m.user_id
  FROM public.committee_actions a
  JOIN public.committee_cycle_members m ON m.cycle_id=a.cycle_id AND m.user_id=a.owner_id
  WHERE a.owner_id IS NOT NULL AND a.status<>'done' AND a.due_date<v_today
  UNION
  SELECT a.id,a.cycle_id,a.title,a.due_date,ur.user_id
  FROM public.committee_actions a CROSS JOIN public.user_roles ur
  WHERE ur.role='admin' AND a.status<>'done' AND a.due_date<v_today
 )
 INSERT INTO public.committee_reminders(user_id,event_type,event_id,due_on,cycle_id,title,body)
 SELECT user_id,'action_overdue',event_id,due_date,cycle_id,'توصية متأخرة: '||title,'انتهى موعد التسليم ولم تُسجل التوصية كمكتملة.'
 FROM recipients
 ON CONFLICT(user_id,event_type,event_id,due_on) DO NOTHING;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 v_count := v_count + v_rows;
 RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.generate_committee_reminders() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.generate_committee_reminders() TO service_role;

-- Run daily at 08:00 Asia/Riyadh (05:00 UTC); idempotent inserts prevent duplicate reminders.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='generate-committee-reminders-daily') THEN
  PERFORM cron.unschedule((SELECT jobid FROM cron.job WHERE jobname='generate-committee-reminders-daily' LIMIT 1));
 END IF;
 PERFORM cron.schedule('generate-committee-reminders-daily','0 5 * * *','SELECT public.generate_committee_reminders();');
END;
$$;
