-- Follow-up tasks (upgrade/tasks): one row per follow-up a salesperson assigns, with assignee, due date, priority and
-- a lifecycle status (src/lib/tasks/taskMachine.ts). Supersedes the JSON list buyer_selections.custom_pricing.followUps,
-- which stays in place READ-ONLY (backfilled below; legacy_id = '<submission id>:<follow-up id>' keeps re-runs from
-- duplicating). Staff and admins only: buyers have no policy here, so RLS gives them nothing.
-- No new SECURITY DEFINER code: policies use the existing public.is_staff / public.has_role helpers (0006 / base
-- schema); the two trigger functions run as the caller.
-- Additive and idempotent; safe to re-run. Apply BEFORE publishing the frontend / task-digest function.

CREATE TABLE IF NOT EXISTS public.follow_up_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.buyer_selections(id) ON DELETE CASCADE,
  quote_line_id uuid REFERENCES public.quote_lines(id) ON DELETE SET NULL,
  title text NOT NULL,
  details text,
  assignee_user_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  due_date date,
  priority text NOT NULL DEFAULT 'normal',
  status text NOT NULL DEFAULT 'open',
  client_visible boolean NOT NULL DEFAULT false,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  legacy_id text UNIQUE,
  CONSTRAINT follow_up_tasks_title_check CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 300),
  CONSTRAINT follow_up_tasks_priority_check CHECK (priority IN ('normal', 'high', 'urgent')),
  CONSTRAINT follow_up_tasks_status_check CHECK (status IN ('open', 'waiting_buyer', 'waiting_office', 'done', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS follow_up_tasks_assignee_idx ON public.follow_up_tasks (assignee_user_id, status, due_date);
CREATE INDEX IF NOT EXISTS follow_up_tasks_submission_idx ON public.follow_up_tasks (submission_id);

-- updated_at maintenance (the project's existing update_updated_at_column()).
DROP TRIGGER IF EXISTS set_updated_at ON public.follow_up_tasks;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.follow_up_tasks
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- completed_at follows status (set on entering 'done', cleared on leaving it); created_by never changes after insert
-- (the "creator or admin may delete" policy depends on it).
CREATE OR REPLACE FUNCTION public.follow_up_tasks_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;
  IF NEW.status = 'done' THEN
    NEW.completed_at := now();
    IF TG_OP = 'UPDATE' THEN
      IF OLD.status = 'done' AND OLD.completed_at IS NOT NULL THEN
        NEW.completed_at := OLD.completed_at;
      END IF;
    END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS follow_up_tasks_stamp ON public.follow_up_tasks;
CREATE TRIGGER follow_up_tasks_stamp BEFORE INSERT OR UPDATE ON public.follow_up_tasks
FOR EACH ROW EXECUTE FUNCTION public.follow_up_tasks_stamp();

-- RLS: staff and admins read, add and edit every task; a task is deleted only by its creator or an admin.
ALTER TABLE public.follow_up_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff view follow-up tasks" ON public.follow_up_tasks;
CREATE POLICY "Staff view follow-up tasks" ON public.follow_up_tasks
  FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Staff add follow-up tasks" ON public.follow_up_tasks;
CREATE POLICY "Staff add follow-up tasks" ON public.follow_up_tasks
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Staff update follow-up tasks" ON public.follow_up_tasks;
CREATE POLICY "Staff update follow-up tasks" ON public.follow_up_tasks
  FOR UPDATE TO authenticated
  USING (public.is_staff(auth.uid()))
  WITH CHECK (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Creator or admin delete follow-up tasks" ON public.follow_up_tasks;
CREATE POLICY "Creator or admin delete follow-up tasks" ON public.follow_up_tasks
  FOR DELETE TO authenticated
  USING ((public.is_staff(auth.uid()) AND created_by = auth.uid()) OR public.has_role(auth.uid(), 'admin'));

-- Realtime: useFollowUpTasks / the nav badge subscribe to postgres_changes on this table.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'follow_up_tasks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.follow_up_tasks;
  END IF;
END
$$;

-- Backfill: one task per JSON follow-up (custom_pricing.followUps). Idempotent through legacy_id; the JSON is left as is.
-- Malformed entries are tolerated: a non-array list yields nothing, an entry without text is skipped, a missing id
-- falls back to its 1-based position, `done` / `clientVisible` count only when they are JSON true.
-- A note longer than 300 characters gets a shortened title, trimmed again after the cut (a cut that lands on a space
-- would otherwise fail follow_up_tasks_title_check), and its full original text is kept in details.
INSERT INTO public.follow_up_tasks (submission_id, title, details, status, client_visible, created_by, legacy_id)
SELECT bs.id,
       btrim(left(btrim(f.value ->> 'text'), 300)),
       CASE WHEN char_length(btrim(f.value ->> 'text')) > 300 THEN btrim(f.value ->> 'text') END,
       CASE WHEN f.value -> 'done' = 'true'::jsonb THEN 'done' ELSE 'open' END,
       coalesce(f.value -> 'clientVisible' = 'true'::jsonb, false),
       NULL,
       bs.id::text || ':' || coalesce(nullif(f.value ->> 'id', ''), 'idx' || f.ord::text)
FROM public.buyer_selections bs
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(bs.custom_pricing -> 'followUps') = 'array' THEN bs.custom_pricing -> 'followUps' ELSE '[]'::jsonb END
) WITH ORDINALITY AS f(value, ord)
WHERE jsonb_typeof(f.value) = 'object'
  AND btrim(coalesce(f.value ->> 'text', '')) <> ''
ON CONFLICT (legacy_id) DO NOTHING;
