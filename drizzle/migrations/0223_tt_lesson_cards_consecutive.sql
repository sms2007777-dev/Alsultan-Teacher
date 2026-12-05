ALTER TABLE public.tt_lesson_cards ADD COLUMN consecutive smallint NOT NULL DEFAULT 1;
ALTER TABLE public.tt_lesson_cards ADD CONSTRAINT tt_card_consecutive_range CHECK (consecutive >= 1 AND consecutive <= weekly);
COMMENT ON COLUMN public.tt_lesson_cards.consecutive IS 'Required consecutive teaching periods per block; remaining weekly periods form a shorter final block.';