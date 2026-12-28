ALTER TABLE public.assignments
  ADD COLUMN acknowledged_at timestamptz,
  ADD COLUMN acknowledged_by uuid;

CREATE OR REPLACE FUNCTION public.assignment_ack_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE via_ack boolean := coalesce(current_setting('app.assignment_ack', true), '') = '1';
BEGIN
  IF tg_op = 'INSERT' THEN
    IF NOT via_ack THEN NEW.acknowledged_at := NULL; NEW.acknowledged_by := NULL; END IF;
    RETURN NEW;
  END IF;
  IF NOT NEW.signed THEN
    NEW.acknowledged_at := NULL; NEW.acknowledged_by := NULL;
  ELSIF NOT via_ack THEN
    NEW.acknowledged_at := OLD.acknowledged_at; NEW.acknowledged_by := OLD.acknowledged_by;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER assignments_ack_guard BEFORE INSERT OR UPDATE ON public.assignments
FOR EACH ROW EXECUTE FUNCTION public.assignment_ack_guard();

CREATE OR REPLACE FUNCTION public.acknowledge_assignment(_id uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.assignments; t timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO r FROM public.assignments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR NOT (trim(r.person_name) = ANY (public.my_person_names())) THEN
    RAISE EXCEPTION 'assignment not yours';
  END IF;
  IF r.signed THEN RETURN r.acknowledged_at; END IF;
  PERFORM set_config('app.assignment_ack', '1', true);
  UPDATE public.assignments SET signed = true, acknowledged_at = now(), acknowledged_by = auth.uid()
    WHERE id = _id RETURNING acknowledged_at INTO t;
  PERFORM set_config('app.assignment_ack', '', true);
  RETURN t;
END $$;

REVOKE ALL ON FUNCTION public.acknowledge_assignment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_assignment(uuid) TO authenticated;