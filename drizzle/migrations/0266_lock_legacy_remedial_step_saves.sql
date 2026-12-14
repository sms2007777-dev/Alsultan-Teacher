CREATE OR REPLACE FUNCTION public.save_remedial_steps(_analysis_id uuid,_plan_id text,_official jsonb,_approve boolean,_signature text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT public.save_remedial_steps(_analysis_id,_plan_id,_official,_approve,_signature,NULL::jsonb)
$$;
REVOKE ALL ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_remedial_steps(uuid,text,jsonb,boolean,text) TO authenticated;
