CREATE TABLE public.document_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  file_name text NOT NULL,
  document_type text NOT NULL DEFAULT 'Unknown',
  verdict text NOT NULL,
  confidence integer NOT NULL,
  summary text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.document_checks TO authenticated;
GRANT ALL ON public.document_checks TO service_role;
ALTER TABLE public.document_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own select" ON public.document_checks FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own insert" ON public.document_checks FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own delete" ON public.document_checks FOR DELETE TO authenticated USING (auth.uid() = user_id);