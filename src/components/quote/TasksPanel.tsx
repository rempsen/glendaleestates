// Console follow-up tasks (supersedes the old JSON follow-up checklist in NotesPanels). Quick-add row (title, assignee,
// due chips, priority), list grouped Overdue / Today / Upcoming / No date / Done (collapsed), inline status moves from
// the task machine, a side sheet for details, Undo toasts for complete / cancel / delete. Data: useSubmissionTasks
// (react-query + realtime); writes: src/lib/tasks/tasksApi.ts via useTaskActions.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Circle, Link2, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { StoredLine } from '@/lib/quoteLinesReducer';
import { useAuth } from '@/hooks/useAuth';
import { useSubmissionTasks } from '@/hooks/useFollowUpTasks';
import { useTaskActions } from '@/components/tasks/useTaskActions';
import {
  AssigneeSelect, ClientVisibleMark, DueLabel, DuePicker, PrioritySelect, PriorityTag, StatusMenu, TaskDetailSheet,
  type TaskLineOption,
} from '@/components/tasks/TaskBits';
import { personName, type TaskPerson } from '@/lib/tasks/taskPeople';
import { BUCKET_LABELS, BUCKET_ORDER, groupTasks, winnipegToday, type TaskBucket, type TaskEventType, type TaskPriority } from '@/lib/tasks/taskMachine';
import { TASK_TITLE_MAX, type FollowUpTask } from '@/lib/tasks/tasksApi';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ADD_TASK_EVENT } from '@/lib/commandRegistry';

export interface TasksPanelProps {
  submissionId: string | null | undefined;
  /** The console's quote lines, for "link to a line". */
  lines: readonly StoredLine[];
  /** Staff directory (staff_directory() RPC), as the console already loads it for Flag-to. */
  people: readonly TaskPerson[];
}

const lineLabel = (l: Pick<StoredLine, 'location' | 'label'>) => [l.location, l.label].filter(Boolean).join(' · ');

export function TasksPanel({ submissionId, lines, people }: TasksPanelProps) {
  const { user } = useAuth();
  const { tasks, loading, error } = useSubmissionTasks(submissionId);
  const act = useTaskActions();
  const today = winnipegToday(new Date());
  const groups = useMemo(() => groupTasks(tasks, today), [tasks, today]);
  const lineOptions: TaskLineOption[] = useMemo(
    () => lines.filter((l) => l.status !== 'removed').map((l) => ({ id: l.id, label: lineLabel(l) })),
    [lines],
  );
  const lineById = useMemo(() => new Map(lines.map((l) => [l.id, lineLabel(l)])), [lines]);

  // Quick-add state. The assignee defaults to the signed-in person when they are in the directory.
  const me = user?.id && people.some((p) => p.user_id === user.id) ? user.id : null;
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState<string | null | undefined>(undefined);
  const [due, setDue] = useState<string | null>(null);
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [adding, setAdding] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  // Command palette "Add task" (T): bring the quick-add into view and focus it.
  useEffect(() => {
    const focus = () => {
      document.getElementById('tasks')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      titleRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener(ADD_TASK_EVENT, focus);
    return () => window.removeEventListener(ADD_TASK_EVENT, focus);
  }, []);
  const effectiveAssignee = assignee === undefined ? me : assignee;

  const [openId, setOpenId] = useState<string | null>(null);
  const openTask = tasks.find((t) => t.id === openId) ?? null;

  // Deep link from the daily digest: /admin/quotes/:id#task-<id> scrolls to the task and opens it.
  const handledHash = useRef(false);
  useEffect(() => {
    if (handledHash.current || !tasks.length) return;
    const m = /^#task-(.+)$/.exec(window.location.hash);
    if (!m) return;
    handledHash.current = true;
    const id = decodeURIComponent(m[1]);
    if (!tasks.some((t) => t.id === id)) return;
    requestAnimationFrame(() => document.getElementById(`task-${id}`)?.scrollIntoView({ block: 'center' }));
    setOpenId(id);
  }, [tasks]);

  const add = async () => {
    const t = title.replace(/\s+/g, ' ').trim();
    if (!t || !submissionId || adding) return;
    setAdding(true);
    const created = await act.create({ submission_id: submissionId, title: t, assignee_user_id: effectiveAssignee ?? null, due_date: due, priority });
    setAdding(false);
    if (created) { setTitle(''); setDue(null); setPriority('normal'); titleRef.current?.focus(); }
  };

  const active = tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled').length;
  const overdue = groups.overdue.length;

  return (
    <Card id="tasks">
      <CardHeader className="flex flex-row items-baseline justify-between gap-3 space-y-0 p-4 pb-2">
        <div className="flex items-baseline gap-3">
          <CardTitle className="text-base font-semibold">Tasks</CardTitle>
          <span className="text-sm text-muted-foreground tabular-nums">
            {active} open{overdue ? <> · <span className="font-medium text-destructive">{overdue} overdue</span></> : null}
          </span>
        </div>
        <Link to="/admin/tasks" className="inline-flex items-center gap-0.5 rounded text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          All tasks <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </CardHeader>
      <CardContent className="space-y-4 p-4 pt-2">
        <form
          className="space-y-2 rounded-md border bg-muted/30 p-3"
          onSubmit={(e) => { e.preventDefault(); void add(); }}
          aria-label="Add a task"
        >
          <div className="flex gap-2">
            <Input
              ref={titleRef} value={title} maxLength={TASK_TITLE_MAX} onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a task, e.g. Confirm grout colour with buyer" aria-label="New task title"
              className="h-9 bg-background" disabled={!submissionId}
            />
            <Button type="submit" className="h-9" disabled={!title.trim() || adding || !submissionId}>{adding ? 'Adding…' : 'Add'}</Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <AssigneeSelect value={effectiveAssignee ?? null} people={people} onChange={setAssignee} className="w-44 bg-background" />
            <DuePicker value={due} today={today} onChange={setDue} compact />
            <PrioritySelect value={priority} onChange={setPriority} className="w-28 bg-background" />
          </div>
        </form>

        {error && <p role="alert" className="text-sm text-destructive">Could not load tasks: {error}</p>}
        {loading ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading tasks">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
          </div>
        ) : !tasks.length ? (
          <p className="text-sm text-muted-foreground">No tasks for this home yet. Add one above, give it an owner and a due date.</p>
        ) : (
          <div className="space-y-4">
            {BUCKET_ORDER.filter((b) => b !== 'done' && groups[b].length).map((b) => (
              <TaskGroup key={b} bucket={b} tasks={groups[b]}>
                {groups[b].map((t) => (
                  <TaskRow
                    key={t.id} task={t} today={today} people={people} lineLabel={t.quote_line_id ? lineById.get(t.quote_line_id) ?? 'Removed line' : null}
                    onOpen={() => setOpenId(t.id)} onEvent={(e) => void act.event(t, e)}
                  />
                ))}
              </TaskGroup>
            ))}
            {groups.done.length > 0 && (
              <Collapsible>
                <CollapsibleTrigger className="group flex items-center gap-1 rounded text-xs font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
                  Done <span className="tabular-nums">({groups.done.length})</span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="mt-1 divide-y">
                    {groups.done.map((t) => (
                      <TaskRow
                        key={t.id} task={t} today={today} people={people} lineLabel={t.quote_line_id ? lineById.get(t.quote_line_id) ?? 'Removed line' : null}
                        onOpen={() => setOpenId(t.id)} onEvent={(e) => void act.event(t, e)}
                      />
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            )}
          </div>
        )}
      </CardContent>

      <TaskDetailSheet
        task={openTask} open={!!openTask} onOpenChange={(o) => { if (!o) setOpenId(null); }}
        today={today} people={people} lines={lineOptions}
        onPatch={(t, p) => void act.patch(t, p)}
        onEvent={(t, e) => void act.event(t, e)}
        onDelete={(t) => { setOpenId(null); void act.remove(t); }}
        canDelete={openTask ? act.canDelete(openTask) : false}
      />
    </Card>
  );
}

function TaskGroup({ bucket, tasks, children }: { bucket: TaskBucket; tasks: FollowUpTask[]; children: React.ReactNode }) {
  return (
    <section aria-label={`${BUCKET_LABELS[bucket]} tasks`}>
      <h3 className={cn('mb-1 text-xs font-medium uppercase tracking-wide', bucket === 'overdue' ? 'text-destructive' : 'text-muted-foreground')}>
        {BUCKET_LABELS[bucket]} <span className="tabular-nums">({tasks.length})</span>
      </h3>
      <ul className="divide-y">{children}</ul>
    </section>
  );
}

function TaskRow({ task, today, people, lineLabel: linked, onOpen, onEvent }: {
  task: FollowUpTask; today: string; people: readonly TaskPerson[]; lineLabel: string | null;
  onOpen: () => void; onEvent: (e: TaskEventType) => void;
}) {
  const finished = task.status === 'done' || task.status === 'cancelled';
  return (
    <li id={`task-${task.id}`} className="flex items-start gap-2 py-2 scroll-mt-24">
      <button
        type="button"
        onClick={() => onEvent(finished ? 'REOPEN' : 'COMPLETE')}
        aria-label={finished ? `Reopen: ${task.title}` : `Mark done: ${task.title}`}
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {task.status === 'done' ? <Check className="h-4 w-4 text-primary" aria-hidden />
          : task.status === 'cancelled' ? <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            : <Circle className="h-4 w-4" aria-hidden />}
      </button>
      <div className="min-w-0 flex-1">
        <button
          type="button" onClick={onOpen}
          className={cn(
            'block max-w-full truncate rounded text-left text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            finished && 'text-muted-foreground line-through',
          )}
        >
          {task.title}
        </button>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          {!finished && <DueLabel task={task} today={today} />}
          <span className="text-muted-foreground">{personName(people, task.assignee_user_id)}</span>
          <PriorityTag priority={task.priority} />
          {task.client_visible && <ClientVisibleMark />}
          {linked && (
            <span className="inline-flex max-w-[16rem] items-center gap-1 truncate text-muted-foreground">
              <Link2 className="h-3 w-3 shrink-0" aria-hidden /> <span className="truncate">{linked}</span>
            </span>
          )}
        </div>
      </div>
      <StatusMenu task={task} onEvent={onEvent} />
    </li>
  );
}
