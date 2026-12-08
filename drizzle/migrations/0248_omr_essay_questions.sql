ALTER TABLE public.omr_exams ADD COLUMN IF NOT EXISTS essay_questions jsonb NOT NULL DEFAULT '[]'::jsonb;
COMMENT ON COLUMN public.omr_exams.essay_questions IS 'Essay questions corrected by hand: number, text, points, subject, writing lines.';

CREATE OR REPLACE FUNCTION public.omr_guard_locked() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF OLD.locked AND (NEW.title,NEW.subject,NEW.grade,NEW.section,NEW.question_count,NEW.option_count,NEW.parts,NEW.answer_key,NEW.restart_numbering,NEW.essay_questions,NEW.locked) IS DISTINCT FROM (OLD.title,OLD.subject,OLD.grade,OLD.section,OLD.question_count,OLD.option_count,OLD.parts,OLD.answer_key,OLD.restart_numbering,OLD.essay_questions,OLD.locked) THEN RAISE EXCEPTION 'نموذج الإجابة مقفل ولا يمكن تغييره'; END IF; RETURN NEW; END $$;

COMMENT ON FUNCTION public.omr_guard_locked() IS 'Blocks edits to a locked exam, including its essay questions.';