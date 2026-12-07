ALTER TABLE public.omr_exams DROP CONSTRAINT IF EXISTS omr_exams_question_count_check;
ALTER TABLE public.omr_exams
  ADD CONSTRAINT omr_exams_question_count_check CHECK (question_count IN (20,40,50,60));