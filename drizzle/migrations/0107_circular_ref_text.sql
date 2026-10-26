ALTER TABLE public.circulars ADD COLUMN IF NOT EXISTS circular_ref text;
UPDATE public.circulars SET circular_ref = circular_no::text WHERE circular_ref IS NULL AND circular_no IS NOT NULL;
COMMENT ON COLUMN public.circulars.circular_no IS 'DEPRECATED: replaced by circular_ref';