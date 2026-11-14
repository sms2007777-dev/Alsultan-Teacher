ALTER TABLE public.curriculum_executions ADD COLUMN ahead_agrees boolean;
COMMENT ON COLUMN public.curriculum_executions.ahead_agrees IS 'Admin-reviewed alignment of ahead status; NULL means pending review, true suitable, false excessive. Legacy postponed is presented as delayed without rewriting history.';
CREATE OR REPLACE FUNCTION public.curriculum_exec_history() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status <> 'ahead' THEN NEW.ahead_agrees := NULL; END IF;
  NEW.updated_at := now();
  NEW.history := coalesce(CASE WHEN TG_OP = 'UPDATE' THEN OLD.history END, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('status', NEW.status, 'ahead_agrees', NEW.ahead_agrees, 'exec_date', NEW.exec_date, 'note', NEW.note, 'by', auth.uid(), 'at', now()));
  RETURN NEW;
END $$;