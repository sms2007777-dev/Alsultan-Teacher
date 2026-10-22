ALTER TABLE public.circulars ADD COLUMN circular_no integer;

UPDATE public.circulars c
SET circular_no = s.rn
FROM (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id)::int AS rn
  FROM public.circulars
) s
WHERE s.id = c.id;