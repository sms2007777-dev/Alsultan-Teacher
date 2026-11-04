ALTER TABLE public.circulars ADD COLUMN IF NOT EXISTS internal_letter BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.circulars c
SET internal_letter = TRUE
WHERE EXISTS (SELECT 1 FROM public.circular_letters l WHERE l.id = c.id);

COMMENT ON COLUMN public.circulars.internal_letter IS 'true when the circular was created from a circular letter (internal)';