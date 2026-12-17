CREATE TABLE public.game_competitions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, title text NOT NULL, timed boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.game_competitions TO authenticated;
GRANT ALL ON public.game_competitions TO service_role;
ALTER TABLE public.game_competitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY game_competitions_owner_read ON public.game_competitions FOR SELECT TO authenticated USING (owner_id=(select auth.uid()) AND (select public.can_manage_participation()));
CREATE POLICY game_competitions_owner_create ON public.game_competitions FOR INSERT TO authenticated WITH CHECK (owner_id=(select auth.uid()) AND (select public.can_manage_participation()));
CREATE INDEX game_competitions_owner_created_idx ON public.game_competitions(owner_id,created_at DESC);
CREATE TABLE public.game_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), competition_id uuid NOT NULL REFERENCES public.game_competitions(id), token_hash text NOT NULL UNIQUE, participant_name text NOT NULL, challenge text NOT NULL, questions jsonb NOT NULL, question_index integer NOT NULL DEFAULT 0, phase text NOT NULL DEFAULT 'answer', question_started_at timestamptz NOT NULL DEFAULT now(), score integer NOT NULL DEFAULT 0, elapsed_ms bigint NOT NULL DEFAULT 0, correct_count integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz
);
GRANT ALL ON public.game_attempts TO service_role;
ALTER TABLE public.game_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX game_attempts_board_idx ON public.game_attempts(competition_id,challenge,score DESC,elapsed_ms,id) WHERE completed_at IS NOT NULL;
CREATE INDEX game_attempts_created_idx ON public.game_attempts(created_at);
