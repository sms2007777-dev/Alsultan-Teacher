ALTER TABLE public.tt_fairness_settings
  ADD COLUMN generation_weights jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.tt_versions
  ADD COLUMN generation_report jsonb;

COMMENT ON COLUMN public.tt_fairness_settings.generation_weights IS 'أوزان القيود المرنة لمولد الجدول التلقائي';
COMMENT ON COLUMN public.tt_versions.generation_report IS 'تقرير التوليد: النطاق والمحاولات ونسبة الإنجاز والحصص المتعذرة وأسبابها';