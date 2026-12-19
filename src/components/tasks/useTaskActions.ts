// Task writes with the console's feedback conventions (DESIGN.md): no confirm dialogs; complete / cancel / delete show
// an Undo toast. Undo of a status change goes back along the task machine (restoreStatus); undo of a delete re-creates
// the row with its id. Conflicts say "Reloaded — …" and the hook refetches.
import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { useTaskMutations } from '@/hooks/useFollowUpTasks';
import { canDeleteTask, isTaskConflict, TASK_CONFLICT_MESSAGE, type FollowUpTask, type NewTaskInput, type TaskPatch } from '@/lib/tasks/tasksApi';
import { STATUS_LABELS, type TaskEventType } from '@/lib/tasks/taskMachine';

const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);

export function useTaskActions() {
  const m = useTaskMutations();
  const { user } = useAuth();
  const { isAdmin } = useRole();
  const me = useMemo(() => ({ userId: user?.id ?? null, isAdmin }), [user?.id, isAdmin]);

  const fail = useCallback((e: unknown, what: string) => {
    if (isTaskConflict(e)) toast.warning(TASK_CONFLICT_MESSAGE);
    else toast.error(what, { description: e instanceof Error ? e.message : String(e) });
  }, []);

  const create = useCallback(async (input: NewTaskInput): Promise<FollowUpTask | null> => {
    try { return await m.create(input); } catch (e) { fail(e, 'Could not add the task'); return null; }
  }, [m, fail]);

  const patch = useCallback(async (task: FollowUpTask, p: TaskPatch) => {
    try { await m.update(task, p); } catch (e) { fail(e, 'Could not save the task'); }
  }, [m, fail]);

  const event = useCallback(async (task: FollowUpTask, e: TaskEventType) => {
    try {
      const next = await m.transition(task, e);
      if (e === 'COMPLETE' || e === 'CANCEL') {
        toast(`${e === 'COMPLETE' ? 'Done' : 'Cancelled'}: ${clip(task.title)}`, {
          action: {
            label: 'Undo',
            onClick: () => {
              void m.restore(next, task.status).then(
                () => toast.success(`Back to ${STATUS_LABELS[task.status].toLowerCase()}`),
                (err) => fail(err, 'Could not undo'),
              );
            },
          },
        });
      }
    } catch (err) { fail(err, 'Could not change the status'); }
  }, [m, fail]);

  const remove = useCallback(async (task: FollowUpTask) => {
    try {
      await m.remove(task, me);
      toast(`Deleted: ${clip(task.title)}`, {
        action: { label: 'Undo', onClick: () => { void m.recreate(task).catch((err) => fail(err, 'Could not restore the task')); } },
      });
    } catch (e) { fail(e, 'Could not delete the task'); }
  }, [m, me, fail]);

  const canDelete = useCallback((task: FollowUpTask) => canDeleteTask(task, me), [me]);

  return { create, patch, event, remove, canDelete, me };
}
