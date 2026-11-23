ALTER TABLE public.educational_resources ADD COLUMN IF NOT EXISTS folder text;
UPDATE public.educational_resources SET folder = 'أوراق عمل لغتي — الصف الثالث · الفصل الأول'
 WHERE kind = 'worksheet' AND folder IS NULL AND subject = 'لغتي' AND grade = 3 AND semester = 1;
UPDATE public.educational_resources SET folder = regexp_replace(COALESCE(source_name,'أوراق عمل'), '\.pdf$', '', 'i')
 WHERE kind = 'worksheet' AND folder IS NULL;