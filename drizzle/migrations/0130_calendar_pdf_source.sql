ALTER TABLE public.school_calendar ADD COLUMN IF NOT EXISTS source_pdf_url text;
ALTER TABLE public.school_calendar ADD COLUMN IF NOT EXISTS source_pdf_name text;