CREATE TABLE public.student_level_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  phone text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.student_level_sessions TO service_role;
ALTER TABLE public.student_level_sessions ENABLE ROW LEVEL SECURITY;
CREATE INDEX student_level_sessions_expiry_idx ON public.student_level_sessions (expires_at);

CREATE TABLE public.student_level_access_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone_hash text NOT NULL,
  ip_hash text NOT NULL,
  result text NOT NULL CHECK (result IN ('matched','unmatched','invalid','rate_limited')),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.student_level_access_logs TO service_role;
ALTER TABLE public.student_level_access_logs ENABLE ROW LEVEL SECURITY;
CREATE INDEX student_level_access_phone_time_idx ON public.student_level_access_logs (phone_hash, created_at DESC);
CREATE INDEX student_level_access_ip_time_idx ON public.student_level_access_logs (ip_hash, created_at DESC);

CREATE OR REPLACE FUNCTION public.student_level_phone(_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE d text;
BEGIN
  d := translate(coalesce(_raw, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  d := regexp_replace(d, '[^0-9]', '', 'g');
  IF d LIKE '00%' THEN d := substr(d, 3); END IF;
  IF d ~ '^05[0-9]{8}$' THEN d := '966' || substr(d, 2);
  ELSIF d ~ '^5[0-9]{8}$' THEN d := '966' || d;
  END IF;
  IF d ~ '^9665[0-9]{8}$' OR d ~ '^[1-9][0-9]{7,14}$' THEN RETURN d; END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.student_level_phone(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_level_phone(text) TO service_role;

CREATE OR REPLACE FUNCTION public.student_level_access(_token_hash text, _phone text, _phone_hash text, _ip_hash text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE matched boolean;
BEGIN
  IF _token_hash !~ '^[0-9a-f]{64}$' OR length(_phone_hash) <> 64 OR length(_ip_hash) <> 64 THEN
    RAISE EXCEPTION 'invalid access payload';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(_phone_hash));
  PERFORM pg_advisory_xact_lock(hashtext(_ip_hash));
  IF (SELECT count(*) FROM public.student_level_access_logs WHERE created_at > now() - interval '15 minutes' AND (phone_hash = _phone_hash OR ip_hash = _ip_hash)) >= 5
     AND (SELECT count(*) FROM public.student_level_access_logs WHERE created_at > now() - interval '15 minutes' AND phone_hash = _phone_hash) >= 5 THEN
    INSERT INTO public.student_level_access_logs (phone_hash, ip_hash, result) VALUES (_phone_hash, _ip_hash, 'rate_limited');
    RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
  END IF;
  IF (SELECT count(*) FROM public.student_level_access_logs WHERE created_at > now() - interval '15 minutes' AND ip_hash = _ip_hash) >= 30 THEN
    INSERT INTO public.student_level_access_logs (phone_hash, ip_hash, result) VALUES (_phone_hash, _ip_hash, 'rate_limited');
    RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
  END IF;
  IF _phone !~ '^[1-9][0-9]{7,14}$' THEN
    INSERT INTO public.student_level_access_logs (phone_hash, ip_hash, result) VALUES (_phone_hash, _ip_hash, 'invalid');
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.communication_contacts
    WHERE category = 'parent' AND btrim(student_name) <> '' AND public.student_level_phone(phone) = _phone
  ) INTO matched;
  IF NOT matched THEN
    INSERT INTO public.student_level_access_logs (phone_hash, ip_hash, result) VALUES (_phone_hash, _ip_hash, 'unmatched');
    RETURN jsonb_build_object('ok', false, 'reason', 'unmatched');
  END IF;
  INSERT INTO public.student_level_sessions (token_hash, phone) VALUES (_token_hash, _phone);
  INSERT INTO public.student_level_access_logs (phone_hash, ip_hash, result) VALUES (_phone_hash, _ip_hash, 'matched');
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.student_level_access(text, text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_level_access(text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.student_level_session(_token_hash text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE parent_phone text;
BEGIN
  IF _token_hash !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT phone INTO parent_phone FROM public.student_level_sessions
  WHERE token_hash = _token_hash AND expires_at > now();
  IF parent_phone IS NULL THEN RETURN NULL; END IF;
  UPDATE public.student_level_sessions SET last_seen_at = now() WHERE token_hash = _token_hash;
  RETURN parent_phone;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.student_level_session(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_level_session(text) TO service_role;

CREATE OR REPLACE FUNCTION public.student_level_logout(_token_hash text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  DELETE FROM public.student_level_sessions WHERE token_hash = _token_hash;
$$;
REVOKE EXECUTE ON FUNCTION public.student_level_logout(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_level_logout(text) TO service_role;