-- Per-caller, per-feature counters for AI calls (Ask, Deepen, Listen).
-- Only the server (service_role) reads or writes this table; RLS with no
-- policies blocks the anon and authenticated roles entirely.
CREATE TABLE public.ai_usage (
  bucket_key text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_key, window_start)
);

CREATE INDEX ai_usage_window_start_idx ON public.ai_usage (window_start);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage FROM anon, authenticated;
GRANT ALL ON public.ai_usage TO service_role;

-- Atomically counts one call in the current fixed window and reports whether
-- the caller is still within p_limit. Old windows are pruned occasionally.
CREATE OR REPLACE FUNCTION public.consume_ai_quota(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_window timestamptz :=
    to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
BEGIN
  INSERT INTO public.ai_usage AS u (bucket_key, window_start, count)
  VALUES (p_key, v_window, 1)
  ON CONFLICT (bucket_key, window_start) DO UPDATE SET count = u.count + 1
  RETURNING u.count INTO v_count;

  IF random() < 0.01 THEN
    DELETE FROM public.ai_usage WHERE window_start < now() - interval '1 day';
  END IF;

  RETURN v_count <= p_limit;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.consume_ai_quota(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_quota(text, integer, integer) TO service_role;
