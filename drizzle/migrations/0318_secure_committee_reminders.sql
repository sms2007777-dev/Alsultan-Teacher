REVOKE UPDATE ON public.committee_reminder_notifications FROM authenticated;
GRANT UPDATE (read_at) ON public.committee_reminder_notifications TO authenticated;
CREATE INDEX IF NOT EXISTS committee_reminder_cycle_idx ON public.committee_reminder_notifications(cycle_id);
COMMENT ON TABLE public.committee_reminder_notifications IS 'Private committee reminders; recipients can only change their read timestamp.';