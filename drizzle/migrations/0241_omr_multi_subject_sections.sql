ALTER TABLE public.omr_exams
  ADD COLUMN IF NOT EXISTS parts jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.omr_exams DROP CONSTRAINT IF EXISTS omr_exams_question_count_check;
ALTER TABLE public.omr_exams
  ADD CONSTRAINT omr_exams_question_count_check CHECK (question_count BETWEEN 1 AND 180);

COMMENT ON COLUMN public.omr_exams.parts IS 'Independent subject sections: subject, question_count (20/50/60), answer_key and per-section scores.';