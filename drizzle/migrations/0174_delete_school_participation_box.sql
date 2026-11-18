CREATE FUNCTION public.delete_school_participation_box(_id uuid, _expected timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.school_participation_boxes;
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_manage_participation() THEN RAISE EXCEPTION 'Not authorized'; END IF;
 SELECT * INTO b FROM public.school_participation_boxes WHERE id = _id AND owner_id = auth.uid() FOR UPDATE;
 IF b.id IS NULL THEN RAISE EXCEPTION 'Box not found'; END IF;
 IF b.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'Box changed'; END IF;
 DELETE FROM public.school_participations WHERE box_id = b.id;
 DELETE FROM public.school_participation_boxes WHERE id = b.id AND owner_id = auth.uid();
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.delete_school_participation_box(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_school_participation_box(uuid, timestamptz) TO authenticated;