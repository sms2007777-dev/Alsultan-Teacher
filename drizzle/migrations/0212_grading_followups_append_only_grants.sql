REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.grading_followups FROM authenticated, anon;
GRANT SELECT, INSERT ON public.grading_followups TO authenticated;
CREATE INDEX grading_followups_observer_idx ON public.grading_followups(observer_id,created_at DESC);