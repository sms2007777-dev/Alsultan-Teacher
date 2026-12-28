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
    IF OLD.acknowledged_at IS NOT NULL AND btrim(NEW.person_name) IS DISTINCT FROM btrim(OLD.person_name) THEN
      NEW.acknowledged_at := NULL; NEW.acknowledged_by := NULL; NEW.signed := false;
    ELSE
      NEW.acknowledged_at := OLD.acknowledged_at; NEW.acknowledged_by := OLD.acknowledged_by;
    END IF;
  END IF;
  RETURN NEW;
END $$;