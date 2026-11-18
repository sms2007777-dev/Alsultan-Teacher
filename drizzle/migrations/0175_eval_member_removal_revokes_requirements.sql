CREATE OR REPLACE FUNCTION public.eval_member_revoke_assignments() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' OR (OLD.role_id,OLD.user_id) IS DISTINCT FROM (NEW.role_id,NEW.user_id) THEN
    DELETE FROM public.eval_assignees a USING public.eval_requirements q
    WHERE a.req_id=q.id AND q.role_id=OLD.role_id AND a.user_id=OLD.user_id;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.eval_member_revoke_assignments() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER eval_member_revoke_assignments_t AFTER DELETE OR UPDATE OF role_id,user_id ON public.eval_role_members FOR EACH ROW EXECUTE FUNCTION public.eval_member_revoke_assignments();