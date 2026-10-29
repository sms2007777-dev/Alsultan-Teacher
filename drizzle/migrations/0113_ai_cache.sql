CREATE TABLE public.ai_cache (key text PRIMARY KEY, response text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.ai_cache TO service_role;
ALTER TABLE public.ai_cache ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.ai_cache IS 'Server-only cache of identical AI requests to avoid repeated credit usage';