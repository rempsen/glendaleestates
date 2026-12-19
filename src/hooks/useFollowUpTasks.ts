// Follow-up tasks data (migration 0018) through react-query, kept live with Supabase Realtime (follow_up_tasks is in
// the supabase_realtime publication, like quote_lines in 0008). Writes go through src/lib/tasks/tasksApi.ts only; each
// mutation writes the returned row into every cached list and the realtime echo then refetches (debounced).
// A conflict (someone else saved first) refetches and rethrows so the caller can say so.
import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import {
  countMyOpenTasks, createTask, deleteTask, isTaskConflict, listTasks, listTasksForSubmission, recreateTask,
  restoreStatus, transitionTask, updateTask, type FollowUpTask, type Me, type NewTaskInput, type TaskListFilters,
  type TaskPatch, type TaskWithHome,
} from '@/lib/tasks/tasksApi';
import type { TaskEventType } from '@/lib/tasks/taskMachine';
import { peopleFromDirectory, type PresetPerson } from '@/lib/addLinePresets';
import type { TaskStatus } from '@shared/taskDates';

const ROOT = 'follow-up-tasks';
const REFETCH_DEBOUNCE_MS = 400;
const client = supabase as never;

/** Invalidates every task query (debounced) whenever a follow_up_tasks row changes; optionally one submission only. */
function useTasksRealtime(qc: QueryClient, submissionId?: string | null, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const filter = submissionId ? { filter: `submission_id=eq.${submissionId}` } : {};
    const channel = supabase
      .channel(`follow-up-tasks-${submissionId ?? 'all'}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'follow_up_tasks', ...filter }, () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => { void qc.invalidateQueries({ queryKey: [ROOT] }); }, REFETCH_DEBOUNCE_MS);
      })
      .subscribe();
    return () => { window.clearTimeout(timer); supabase.removeChannel(channel); };
  }, [qc, submissionId, enabled]);
}

/** Replace (or drop, when `remove`) one task in every cached list. */
function patchCaches(qc: QueryClient, task: FollowUpTask, remove = false) {
  qc.setQueriesData<FollowUpTask[] | TaskWithHome[]>({ queryKey: [ROOT, 'submission', task.submission_id] }, (old) => {
    if (!old) return old;
    const rest = old.filter((t) => t.id !== task.id);
    if (remove) return rest;
    return old.some((t) => t.id === task.id) ? old.map((t) => (t.id === task.id ? { ...t, ...task } : t)) : [...rest, task];
  });
  // Cross-home lists carry the joined home; merge into the existing row (membership is fixed up by the refetch).
  qc.setQueriesData<TaskWithHome[]>({ queryKey: [ROOT, 'list'] }, (old) => {
    if (!old) return old;
    return remove ? old.filter((t) => t.id !== task.id) : old.map((t) => (t.id === task.id ? { ...t, ...task } : t));
  });
}

/** Write helpers shared by the console panel and the Tasks page. */
export function useTaskMutations() {
  const qc = useQueryClient();
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (isTaskConflict(e)) void qc.invalidateQueries({ queryKey: [ROOT] });
      throw e;
    } finally {
      void qc.invalidateQueries({ queryKey: [ROOT, 'count'] });
    }
  }, [qc]);
  const settle = useCallback((t: FollowUpTask) => { patchCaches(qc, t); return t; }, [qc]);
  return useMemo(() => ({
    create: (input: NewTaskInput) => run(() => createTask(client, input).then(settle)),
    update: (task: FollowUpTask, patch: TaskPatch) => run(() => updateTask(client, task, patch).then(settle)),
    transition: (task: FollowUpTask, event: TaskEventType) => run(() => transitionTask(client, task, event).then(settle)),
    restore: (task: FollowUpTask, status: TaskStatus) => run(() => restoreStatus(client, task, status).then(settle)),
    remove: (task: FollowUpTask, me: Me) => run(async () => {
      await deleteTask(client, task, me);
      patchCaches(qc, task, true);
    }),
    recreate: (task: FollowUpTask) => run(() => recreateTask(client, task).then(settle)),
  }), [qc, run, settle]);
}

/** Every task of one home (console panel). */
export function useSubmissionTasks(submissionId: string | null | undefined) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [ROOT, 'submission', submissionId ?? null],
    enabled: !!submissionId,
    queryFn: () => listTasksForSubmission(client, submissionId!),
  });
  useTasksRealtime(qc, submissionId, !!submissionId);
  return { tasks: q.data ?? [], loading: q.isPending && !!submissionId, error: q.error ? (q.error as Error).message : null, refresh: q.refetch };
}

/** Cross-home list (My tasks / All open / Done). */
export function useTaskList(filters: TaskListFilters, enabled = true) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [ROOT, 'list', filters],
    enabled: enabled && (filters.scope !== 'mine' || !!filters.userId),
    queryFn: () => listTasks(client, filters),
  });
  useTasksRealtime(qc, null, enabled);
  return { tasks: q.data ?? [], loading: q.isPending, error: q.error ? (q.error as Error).message : null, refresh: q.refetch };
}

/** Open tasks assigned to the signed-in user, for the nav badge; null until known. Fails quietly (badge hidden). */
export function useMyOpenTaskCount(): number | null {
  const { user } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id ?? null;
  const q = useQuery({
    queryKey: [ROOT, 'count', userId],
    enabled: !!userId,
    staleTime: 30_000,
    retry: false,
    queryFn: () => countMyOpenTasks(client, userId!),
  });
  useTasksRealtime(qc, null, !!userId);
  return q.isSuccess ? q.data : null;
}

/** Staff and admins for assignee pickers (staff_directory() RPC, migration 0009). Empty on failure. */
export function useStaffPeople(): PresetPerson[] {
  const q = useQuery({
    queryKey: ['staff-directory'],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('staff_directory');
      if (error) throw error;
      return peopleFromDirectory(data ?? []);
    },
  });
  return q.data ?? EMPTY_PEOPLE;
}
const EMPTY_PEOPLE: PresetPerson[] = [];
