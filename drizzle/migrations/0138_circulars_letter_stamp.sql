ALTER TABLE public.circulars ADD COLUMN IF NOT EXISTS letter_stamp BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.circulars.letter_stamp IS 'true when the stored PDF file itself already carries the red internal-circular stamp';