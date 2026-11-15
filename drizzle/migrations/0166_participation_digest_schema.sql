CREATE OR REPLACE FUNCTION public.submit_school_participation(_token text,_submission uuid,_name text,_body text,_client_hash text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE b public.school_participation_boxes; existing uuid; fp text; result uuid; BEGIN
 IF _token IS NULL OR _submission IS NULL OR _name IS NULL OR _body IS NULL OR _client_hash IS NULL OR _token !~ '^[a-f0-9]{64}$' OR _client_hash !~ '^[a-f0-9]{64}$' OR char_length(btrim(_body)) NOT BETWEEN 2 AND 5000 OR char_length(btrim(_name))>100 THEN RAISE EXCEPTION 'Invalid participation'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_client_hash, 871));
 SELECT * INTO b FROM public.school_participation_boxes WHERE token=_token FOR SHARE; IF b.id IS NULL THEN RAISE EXCEPTION 'Closed box'; END IF;
 SELECT id INTO existing FROM public.school_participations WHERE box_id=b.id AND submission_id=_submission; IF existing IS NOT NULL THEN RETURN existing; END IF;
 IF NOT b.is_open OR now()<b.starts_at OR now()>=b.ends_at THEN RAISE EXCEPTION 'Closed box'; END IF;
 IF b.name_mode='required' AND btrim(_name)='' THEN RAISE EXCEPTION 'Name required'; END IF;
 IF b.name_mode='anonymous' THEN _name=''; END IF;
 fp=encode(extensions.digest(btrim(_name)||chr(10)||btrim(_body),'sha256'),'hex');
 IF EXISTS(SELECT 1 FROM public.school_participations WHERE box_id=b.id AND fingerprint=fp) THEN RAISE EXCEPTION 'Duplicate participation'; END IF;
 IF EXISTS(SELECT 1 FROM public.school_participations WHERE client_hash=_client_hash AND created_at>now()-interval '30 seconds') OR (SELECT count(*) FROM public.school_participations WHERE client_hash=_client_hash AND created_at>now()-interval '10 minutes')>=5 THEN RAISE EXCEPTION 'Please wait before sending again'; END IF;
 INSERT INTO public.school_participations(box_id,submission_id,name,body,fingerprint,client_hash) VALUES(b.id,_submission,btrim(_name),btrim(_body),fp,_client_hash) RETURNING id INTO result; RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.submit_school_participation(text,uuid,text,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.submit_school_participation(text,uuid,text,text,text) TO service_role;