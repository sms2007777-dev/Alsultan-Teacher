ALTER TABLE public.job_descriptions
  ADD COLUMN organizational_link text NOT NULL DEFAULT '',
  ADD COLUMN job_goal text NOT NULL DEFAULT '',
  ADD COLUMN required_qualifications text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.job_descriptions.organizational_link IS 'Manual organizational reporting relationship for the job description';
COMMENT ON COLUMN public.job_descriptions.job_goal IS 'Manual functional objective for the job description';
COMMENT ON COLUMN public.job_descriptions.required_qualifications IS 'Manual qualifications and experience required for the job description';