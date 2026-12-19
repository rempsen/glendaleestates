-- Console upgrade: custom-price reason on quote lines, and the per-quote notes timeline (quote_notes).
-- Additive and idempotent: every ADD is IF NOT EXISTS, every CREATE POLICY / TRIGGER / CONSTRAINT is preceded by its DROP.
--
-- 1. quote_lines custom price. A line is a "custom price" while price_override_reason is set. original_amount /
--    original_unit_price keep the generator (or previous) price so the console can show it beside the new one and
--    restore it. All three are STAFF-ONLY: get_my_quote_lines (0006) does not return them, and buyer outputs, AI
--    prompts and QuickBooks never read them (scripts/console-notes.test.ts).
ALTER TABLE public.quote_lines ADD COLUMN IF NOT EXISTS price_override_reason text;
ALTER TABLE public.quote_lines ADD COLUMN IF NOT EXISTS original_amount numeric;
ALTER TABLE public.quote_lines ADD COLUMN IF NOT EXISTS original_unit_price numeric;

ALTER TABLE public.quote_lines DROP CONSTRAINT IF EXISTS quote_lines_price_override_reason_check;
ALTER TABLE public.quote_lines ADD CONSTRAINT quote_lines_price_override_reason_check
  CHECK (price_override_reason IS NULL OR char_length(btrim(price_override_reason)) BETWEEN 1 AND 500);

-- 2. quote_notes: staff notes on a quote. Buyers have no policy: buyer-visible notes reach buyers only through outputs.
CREATE TABLE IF NOT EXISTS public.quote_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.buyer_selections(id) ON DELETE CASCADE,
  body text NOT NULL,
  visibility text NOT NULL DEFAULT 'internal',
  pinned boolean NOT NULL DEFAULT false,
  author_user_id uuid DEFAULT auth.uid(),
  author_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT quote_notes_body_check CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  CONSTRAINT quote_notes_visibility_check CHECK (visibility IN ('internal', 'buyer'))
);

CREATE INDEX IF NOT EXISTS quote_notes_submission_idx ON public.quote_notes (submission_id, created_at DESC);

-- Author is stamped from the session, never trusted from the client; identity columns cannot change on UPDATE.
CREATE OR REPLACE FUNCTION public.quote_notes_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.author_user_id := COALESCE(auth.uid(), NEW.author_user_id);
    IF NEW.author_user_id IS NOT NULL THEN
      SELECT COALESCE(NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email, NEW.author_name)
        INTO NEW.author_name
        FROM public.profiles p WHERE p.user_id = NEW.author_user_id;
    END IF;
    NEW.created_at := now();
    NEW.updated_at := now();
  ELSE
    NEW.id := OLD.id;
    NEW.submission_id := OLD.submission_id;
    NEW.author_user_id := OLD.author_user_id;
    NEW.author_name := OLD.author_name;
    NEW.created_at := OLD.created_at;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION public.quote_notes_stamp() OWNER TO postgres;

DROP TRIGGER IF EXISTS quote_notes_stamp ON public.quote_notes;
CREATE TRIGGER quote_notes_stamp BEFORE INSERT OR UPDATE ON public.quote_notes
FOR EACH ROW EXECUTE FUNCTION public.quote_notes_stamp();

ALTER TABLE public.quote_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff view quote notes" ON public.quote_notes;
CREATE POLICY "Staff view quote notes" ON public.quote_notes
  FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Staff add own quote notes" ON public.quote_notes;
CREATE POLICY "Staff add own quote notes" ON public.quote_notes
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff(auth.uid()) AND author_user_id = auth.uid());

DROP POLICY IF EXISTS "Staff update own quote notes" ON public.quote_notes;
CREATE POLICY "Staff update own quote notes" ON public.quote_notes
  FOR UPDATE TO authenticated
  USING (public.is_staff(auth.uid()) AND (author_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')))
  WITH CHECK (public.is_staff(auth.uid()) AND (author_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')));

DROP POLICY IF EXISTS "Staff delete own quote notes" ON public.quote_notes;
CREATE POLICY "Staff delete own quote notes" ON public.quote_notes
  FOR DELETE TO authenticated
  USING (public.is_staff(auth.uid()) AND (author_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')));
