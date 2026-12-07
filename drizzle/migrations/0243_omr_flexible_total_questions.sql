ALTER TABLE public.omr_exams DROP CONSTRAINT IF EXISTS omr_exams_question_count_check;
ALTER TABLE public.omr_exams
  ADD CONSTRAINT omr_exams_question_count_check CHECK (question_count BETWEEN 1 AND 60);