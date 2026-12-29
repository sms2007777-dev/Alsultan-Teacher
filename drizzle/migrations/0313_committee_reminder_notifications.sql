-- Durable, idempotent committee reminders. All calendar comparisons use Riyadh local dates.
CREATE TABLE public.committee_reminder_notifications (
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
CREATE INDEX committee_reminder_inbox_idx ON public.committee_reminder_notifications(user_id, created_at DESC);
ALTER TABLE public.committee_reminder_notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.committee_reminder_notifications TO authenticated;
GRANT ALL ON public.committee_reminder_notifications TO service_role;
CREATE POLICY committee_reminder_read_own ON public.committee_reminder_notifications
 FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY committee_reminder_mark_own ON public.committee_reminder_notifications
 FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
REVOKE INSERT, DELETE ON public.committee_reminder_notifications FROM authenticated;

CREATE OR REPLACE FUNCTION public.generate_committee_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
 r record;
 inserted_count integer := 0;
 inserted_rows integer := 0;
 local_today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
 -- Meeting reminder: all explicitly linked committee members, one Riyadh day before.
 FOR r IN
  SELECT DISTINCT m.user_id, s.id meeting_id, s.cycle_id, s.title meeting_title, c.name cycle_name
  FROM public.committee_sessions s
  JOIN public.committee_cycles c ON c.id=s.cycle_id
  JOIN public.committee_cycle_members m ON m.cycle_id=s.cycle_id
  WHERE m.user_id IS NOT NULL AND s.status='scheduled'
    AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date = local_today + 1
 LOOP
  INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
  VALUES(r.user_id,r.cycle_id,'meeting:'||r.meeting_id::text||':tomorrow','meeting_tomorrow',
   'اجتماع لجنة غداً',r.meeting_title||' · '||r.cycle_name)
  ON CONFLICT(user_id,reminder_key) DO NOTHING;
  GET DIAGNOSTICS inserted_rows = ROW_COUNT;
  inserted_count := inserted_count + inserted_rows;
 END LOOP;

 -- Missing minutes: only linked chair and rapporteur, from two Riyadh calendar days after meeting.
 FOR r IN
  SELECT DISTINCT m.user_id, s.id meeting_id, s.cycle_id, s.title meeting_title, c.name cycle_name
  FROM public.committee_sessions s
  JOIN public.committee_cycles c ON c.id=s.cycle_id
  JOIN public.committee_cycle_members m ON m.cycle_id=s.cycle_id
  WHERE m.user_id IS NOT NULL AND m.member_role IN ('chair','rapporteur')
    AND s.status <> 'cancelled' AND btrim(coalesce(s.minutes,''))=''
    AND (s.starts_at AT TIME ZONE 'Asia/Riyadh')::date <= local_today - 2
 LOOP
  INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
  VALUES(r.user_id,r.cycle_id,'minutes:'||r.meeting_id::text||':missing','minutes_overdue',
   'محضر اجتماع لم يُرفع',r.meeting_title||' · '||r.cycle_name||' — مضى يومان دون رفع المحضر')
  ON CONFLICT(user_id,reminder_key) DO NOTHING;
  GET DIAGNOSTICS inserted_rows = ROW_COUNT;
  inserted_count := inserted_count + inserted_rows;
 END LOOP;

 -- Assigned action owner: two days before due date.
 FOR r IN
  SELECT a.owner_id user_id,a.id action_id,a.cycle_id,a.title action_title,c.name cycle_name
  FROM public.committee_actions a JOIN public.committee_cycles c ON c.id=a.cycle_id
  WHERE a.owner_id IS NOT NULL AND a.status <> 'done' AND a.due_date=local_today+2
 LOOP
  INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
  VALUES(r.user_id,r.cycle_id,'action:'||r.action_id::text||':due-soon','action_due_soon',
   'اقترب موعد تسليم التوصية',r.action_title||' · '||r.cycle_name||' — موعد التسليم بعد يومين')
  ON CONFLICT(user_id,reminder_key) DO NOTHING;
  GET DIAGNOSTICS inserted_rows = ROW_COUNT;
  inserted_count := inserted_count + inserted_rows;
 END LOOP;

 -- Overdue action: one persistent notification per action and owner, never re-created on page visits.
 FOR r IN
  SELECT a.owner_id user_id,a.id action_id,a.cycle_id,a.title action_title,c.name cycle_name,a.due_date
  FROM public.committee_actions a JOIN public.committee_cycles c ON c.id=a.cycle_id
  WHERE a.owner_id IS NOT NULL AND a.status <> 'done' AND a.due_date < local_today
 LOOP
  INSERT INTO public.committee_reminder_notifications(user_id,cycle_id,reminder_key,kind,title,body)
  VALUES(r.user_id,r.cycle_id,'action:'||r.action_id::text||':overdue','action_overdue',
   'توصية متأخرة عن موعد التسليم',r.action_title||' · '||r.cycle_name||' — الموعد المحدد '||r.due_date::text)
  ON CONFLICT(user_id,reminder_key) DO NOTHING;
  GET DIAGNOSTICS inserted_rows = ROW_COUNT;
  inserted_count := inserted_count + inserted_rows;
 END LOOP;
 RETURN inserted_count;
END;
$$;
REVOKE ALL ON FUNCTION public.generate_committee_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_committee_reminders() TO service_role;

-- Supabase projects with pg_cron enabled run this hourly; the function is idempotent.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='committee-reminders-hourly';
  PERFORM cron.schedule('committee-reminders-hourly','0 * * * *',
   'SELECT public.generate_committee_reminders();');
 END IF;
END $$;
