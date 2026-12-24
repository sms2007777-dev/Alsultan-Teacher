CREATE UNIQUE INDEX IF NOT EXISTS result_analyses_derived_source_key
  ON public.result_analyses ((wizard->'derived'->>'source'))
  WHERE wizard->'derived'->>'source' IS NOT NULL;