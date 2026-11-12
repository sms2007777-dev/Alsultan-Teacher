CREATE TABLE public.lateness_deduction_settings (id smallint PRIMARY KEY DEFAULT 1 CHECK(id=1), letter_text text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.lateness_deduction_settings TO authenticated;
GRANT ALL ON public.lateness_deduction_settings TO service_role;
ALTER TABLE public.lateness_deduction_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY lateness_settings_admin ON public.lateness_deduction_settings FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));
CREATE TABLE public.lateness_deduction_decisions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), person_id uuid NOT NULL, is_staff boolean NOT NULL DEFAULT false, person_name text NOT NULL, national_id text NOT NULL DEFAULT '', specialty text NOT NULL DEFAULT '', school_name text NOT NULL DEFAULT '', principal_name text NOT NULL DEFAULT '', rank text NOT NULL DEFAULT '', grade text NOT NULL DEFAULT '', job_number text NOT NULL DEFAULT '', academic_year integer NOT NULL DEFAULT 1448, period_from date NOT NULL, period_to date NOT NULL, total_minutes integer NOT NULL, previous_days integer NOT NULL DEFAULT 0, deduction_days integer NOT NULL CHECK(deduction_days>0), decision_date date NOT NULL DEFAULT CURRENT_DATE, letter_text text NOT NULL CHECK(length(trim(letter_text))>0), closing_text text NOT NULL DEFAULT '', executed_at timestamptz, executed_by uuid, created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(period_to>=period_from));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.lateness_deduction_decisions TO authenticated;
GRANT ALL ON public.lateness_deduction_decisions TO service_role;
ALTER TABLE public.lateness_deduction_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY lateness_decisions_admin_read ON public.lateness_deduction_decisions FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE OR REPLACE FUNCTION public.save_lateness_deduction(_id uuid, _expected timestamptz, _data jsonb, _execute boolean DEFAULT false) RETURNS public.lateness_deduction_decisions LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.lateness_deduction_decisions; p uuid; st boolean; yr integer; df date; dt date; mins integer; prev integer; due integer;
BEGIN
IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Not authorized'; END IF;
IF _id IS NOT NULL THEN SELECT * INTO r FROM public.lateness_deduction_decisions WHERE id=_id FOR UPDATE; IF NOT FOUND OR r.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'Decision changed; reopen it'; END IF; IF r.executed_at IS NOT NULL THEN RAISE EXCEPTION 'Executed decision is immutable'; END IF; END IF;
p:=(_data->>'person_id')::uuid; st:=(_data->>'is_staff')::boolean; yr:=(_data->>'academic_year')::integer; df:=(_data->>'period_from')::date; dt:=(_data->>'period_to')::date;
IF _id IS NOT NULL AND (p<>r.person_id OR st<>r.is_staff OR yr<>r.academic_year OR df<>r.period_from OR dt<>r.period_to) THEN RAISE EXCEPTION 'Decision scope cannot change'; END IF;
IF dt<df OR dt-df>550 THEN RAISE EXCEPTION 'Invalid academic range'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(p::text||st::text||yr::text,0));
IF st THEN SELECT coalesce(sum(minutes),0)::integer INTO mins FROM public.staff_lateness WHERE teacher_id=p AND late_date BETWEEN df AND dt AND NOT excused; ELSE SELECT coalesce(sum(minutes),0)::integer INTO mins FROM public.teacher_lateness WHERE teacher_id=p AND late_date BETWEEN df AND dt AND NOT excused; END IF;
SELECT coalesce(sum(deduction_days),0)::integer INTO prev FROM public.lateness_deduction_decisions WHERE person_id=p AND is_staff=st AND academic_year=yr AND executed_at IS NOT NULL;
due:=greatest(0,mins/420-prev); IF due=0 THEN RAISE EXCEPTION 'No new deduction days'; END IF;
IF _id IS NULL THEN
INSERT INTO public.lateness_deduction_decisions(person_id,is_staff,person_name,national_id,specialty,school_name,principal_name,rank,grade,job_number,academic_year,period_from,period_to,total_minutes,previous_days,deduction_days,decision_date,letter_text,closing_text) VALUES(p,st,_data->>'person_name',coalesce(_data->>'national_id',''),coalesce(_data->>'specialty',''),coalesce(_data->>'school_name',''),coalesce(_data->>'principal_name',''),coalesce(_data->>'rank',''),coalesce(_data->>'grade',''),coalesce(_data->>'job_number',''),yr,df,dt,mins,prev,due,(_data->>'decision_date')::date,_data->>'letter_text',coalesce(_data->>'closing_text','')) RETURNING * INTO r;
ELSE
IF _execute AND (r.deduction_days<>due OR r.total_minutes<>mins OR r.previous_days<>prev) THEN RAISE EXCEPTION 'Totals changed; save and review before execution'; END IF;
UPDATE public.lateness_deduction_decisions SET person_name=_data->>'person_name',national_id=coalesce(_data->>'national_id',''),specialty=coalesce(_data->>'specialty',''),school_name=coalesce(_data->>'school_name',''),principal_name=coalesce(_data->>'principal_name',''),rank=coalesce(_data->>'rank',''),grade=coalesce(_data->>'grade',''),job_number=coalesce(_data->>'job_number',''),total_minutes=mins,previous_days=prev,deduction_days=due,decision_date=(_data->>'decision_date')::date,letter_text=_data->>'letter_text',closing_text=coalesce(_data->>'closing_text',''),executed_at=CASE WHEN _execute THEN now() ELSE NULL END,executed_by=CASE WHEN _execute THEN auth.uid() ELSE NULL END,updated_at=clock_timestamp() WHERE id=_id RETURNING * INTO r;
END IF;
RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.save_lateness_deduction(uuid,timestamptz,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_lateness_deduction(uuid,timestamptz,jsonb,boolean) TO authenticated;
COMMENT ON TABLE public.lateness_deduction_decisions IS 'Annual 420-minute deductions; only confirmed executions consume days, immutable thereafter; locked RPC prevents duplicate execution.';