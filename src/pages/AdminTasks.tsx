// /admin/tasks ("Tasks", staff): follow-up tasks across every home. Tabs: My tasks (assigned to me, active), All open,
// Done. Filters for assignee / priority / status and a text filter over home and title. Rows are keyboard-navigable
// (↑/↓ or j/k move, Enter opens the task, x marks it done, Shift+Enter opens the home's console). Reads
// follow_up_tasks (staff-readable, 0018) and the staff directory; writes through useTaskActions only.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AdminLayout } from '@/components/AdminLayout';
import { useAuth } from '@/hooks/useAuth';
import { useStaffPeople, useTaskList } from '@/hooks/useFollowUpTasks';
import { useTaskActions } from '@/components/tasks/useTaskActions';
import {
  ClientVisibleMark, DueLabel, PriorityTag, StatusMenu, TaskDetailSheet, UNASSIGNED,
} from '@/components/tasks/TaskBits';
import { personName } from '@/lib/tasks/taskPeople';
import {
  compareTasks, formatDueDate, isOverdue, PRIORITY_LABELS, relativeDue, STATUS_LABELS, TASK_PRIORITIES, TASK_STATUSES,
  winnipegToday, type TaskPriority, type TaskStatus,
} from '@/lib/tasks/taskMachine';
import type { TaskScope, TaskWithHome } from '@/lib/tasks/tasksApi';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const ALL = '__all__';
const SCOPES: ReadonlyArray<{ value: TaskScope; label: string }> = [
  { value: 'mine', label: 'My tasks' },
  { value: 'open', label: 'All open' },
  { value: 'done', label: 'Done' },
];
const isScope = (s: string | null): s is TaskScope => s === 'mine' || s === 'open' || s === 'done';

const buyerName = (t: TaskWithHome) => [t.submission?.first_name, t.submission?.last_name].filter(Boolean).join(' ');
const homeText = (t: TaskWithHome) => `Unit ${t.submission?.unit_number ?? '—'}`;

export default function AdminTasks() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const people = useStaffPeople();
  const act = useTaskActions();
  const today = winnipegToday(new Date());
  const [params, setParams] = useSearchParams();
  const scope: TaskScope = isScope(params.get('tab')) ? (params.get('tab') as TaskScope) : 'mine';
  const [assignee, setAssignee] = useState<string>(ALL);
  const [priority, setPriority] = useState<string>(ALL);
  const [status, setStatus] = useState<string>(ALL);
  const [text, setText] = useState('');

  const filters = useMemo(() => ({
    scope,
    userId: user?.id ?? null,
    assignee: scope === 'mine' || assignee === ALL ? null : assignee === UNASSIGNED ? 'unassigned' as const : assignee,
    priority: priority === ALL ? null : priority as TaskPriority,
    status: status === ALL ? null : status as TaskStatus,
  }), [scope, user?.id, assignee, priority, status]);
  const { tasks, loading, error } = useTaskList(filters);

  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    const hit = (t: TaskWithHome) => !q || [t.title, homeText(t), buyerName(t), t.submission?.unit_number ?? ''].some((s) => s.toLowerCase().includes(q));
    const list = tasks.filter(hit);
    return scope === 'done' ? list : [...list].sort(compareTasks);
  }, [tasks, text, scope]);

  // Status filter options per tab (done tab: done / cancelled; others: the three active statuses).
  const statusOptions = TASK_STATUSES.filter((s) => (scope === 'done' ? s === 'done' || s === 'cancelled' : s !== 'done' && s !== 'cancelled'));
  useEffect(() => { setStatus(ALL); }, [scope]);

  // Roving focus over rows.
  const [cursor, setCursor] = useState(0);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  useEffect(() => { setCursor((c) => Math.min(c, Math.max(rows.length - 1, 0))); }, [rows.length]);
  const focusRow = useCallback((i: number) => {
    const n = Math.max(0, Math.min(rows.length - 1, i));
    setCursor(n);
    rowRefs.current[n]?.focus();
  }, [rows.length]);

  const [openId, setOpenId] = useState<string | null>(null);
  const openTask = rows.find((t) => t.id === openId) ?? tasks.find((t) => t.id === openId) ?? null;

  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, i: number, t: TaskWithHome) => {
    if (e.target !== e.currentTarget) return; // keys inside a menu / link inside the row
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); focusRow(i + 1); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); focusRow(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusRow(0); }
    else if (e.key === 'End') { e.preventDefault(); focusRow(rows.length - 1); }
    else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); navigate(`/admin/quotes/${t.submission_id}#task-${t.id}`); }
    else if (e.key === 'Enter') { e.preventDefault(); setOpenId(t.id); }
    else if (e.key === 'x' && t.status !== 'done' && t.status !== 'cancelled') { e.preventDefault(); void act.event(t, 'COMPLETE'); }
  };

  const overdueCount = scope === 'done' ? 0 : rows.filter((t) => isOverdue(t, today)).length;

  return (
    <AdminLayout>
      <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-3">
            <h1 className="font-serif text-2xl">Tasks</h1>
            {!loading && (
              <span className="text-sm text-muted-foreground tabular-nums">
                {rows.length} {scope === 'done' ? 'finished' : 'open'}
                {overdueCount ? <> · <span className="font-medium text-destructive">{overdueCount} overdue</span></> : null}
              </span>
            )}
          </div>
          <p className="hidden text-xs text-muted-foreground md:block">
            <kbd className="rounded border px-1">↑</kbd> <kbd className="rounded border px-1">↓</kbd> move · <kbd className="rounded border px-1">Enter</kbd> open · <kbd className="rounded border px-1">x</kbd> done · <kbd className="rounded border px-1">Shift</kbd>+<kbd className="rounded border px-1">Enter</kbd> go to home
          </p>
        </header>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={scope} onValueChange={(v) => { setParams((p) => { p.set('tab', v); return p; }, { replace: true }); setCursor(0); }}>
            <TabsList>
              {SCOPES.map((s) => <TabsTrigger key={s.value} value={s.value}>{s.label}</TabsTrigger>)}
            </TabsList>
          </Tabs>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter by unit, buyer or task" aria-label="Filter tasks" className="h-8 w-56" />
            {scope !== 'mine' && (
              <Select value={assignee} onValueChange={setAssignee}>
                <SelectTrigger className="h-8 w-40 text-sm" aria-label="Assignee filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Everyone</SelectItem>
                  <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                  {people.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger className="h-8 w-32 text-sm" aria-label="Priority filter"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Any priority</SelectItem>
                {TASK_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{PRIORITY_LABELS[p]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-8 w-40 text-sm" aria-label="Status filter"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Any status</SelectItem>
                {statusOptions.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        {error && <p role="alert" className="text-sm text-destructive">Could not load tasks: {error}</p>}

        <div className="overflow-x-auto rounded-md border bg-card">
          <table className="w-full min-w-[56rem] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="h-9 px-3 font-medium">Home</th>
                <th scope="col" className="h-9 px-3 font-medium">Task</th>
                <th scope="col" className="h-9 px-3 font-medium">{scope === 'done' ? 'Finished' : 'Due'}</th>
                <th scope="col" className="h-9 px-3 font-medium">Priority</th>
                <th scope="col" className="h-9 px-3 font-medium">Assignee</th>
                <th scope="col" className="h-9 px-3 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i} className="border-b last:border-0"><td colSpan={6} className="px-3 py-2"><Skeleton className="h-5 w-full" /></td></tr>
                ))
              ) : !rows.length ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">
                    {text || priority !== ALL || status !== ALL || assignee !== ALL
                      ? 'No tasks match these filters. Clear a filter to see more.'
                      : scope === 'mine'
                        ? 'Nothing assigned to you. Tasks you are given in a quote console show up here.'
                        : scope === 'open' ? 'No open tasks. Add one from a home\'s quote console.' : 'No finished tasks yet.'}
                  </td>
                </tr>
              ) : rows.map((t, i) => {
                const late = isOverdue(t, today);
                return (
                  <tr
                    key={t.id}
                    ref={(el) => { rowRefs.current[i] = el; }}
                    tabIndex={i === cursor ? 0 : -1}
                    onFocus={() => setCursor(i)}
                    onKeyDown={(e) => onRowKey(e, i, t)}
                    onDoubleClick={() => setOpenId(t.id)}
                    aria-label={`${homeText(t)}, ${t.title}`}
                    className={cn(
                      'h-9 border-b last:border-0 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                      late && 'bg-destructive/[0.03]',
                    )}
                  >
                    <td className="whitespace-nowrap px-3 py-1.5">
                      <Link
                        to={`/admin/quotes/${t.submission_id}#task-${t.id}`} tabIndex={-1}
                        className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="font-medium tabular-nums">{homeText(t)}</span>
                        {buyerName(t) && <span className="text-muted-foreground"> · {buyerName(t)}</span>}
                      </Link>
                    </td>
                    <td className="max-w-[24rem] px-3 py-1.5">
                      <button type="button" tabIndex={-1} onClick={() => setOpenId(t.id)} className="block max-w-full truncate rounded text-left hover:underline">
                        {t.title}
                      </button>
                      {t.client_visible && <ClientVisibleMark />}
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-xs">
                      {scope === 'done'
                        ? <span className="tabular-nums text-muted-foreground">{t.completed_at ? formatDueDate(t.completed_at.slice(0, 10), today) : '—'}</span>
                        : t.due_date
                          ? (
                            <span className={cn('tabular-nums', late ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                              {late ? 'Overdue · ' : ''}{relativeDue(t.due_date, today)}
                              <span className={late ? 'text-destructive/80' : undefined}> · {formatDueDate(t.due_date, today)}</span>
                            </span>
                          )
                          : <DueLabel task={t} today={today} />}
                    </td>
                    <td className="px-3 py-1.5 text-xs">{t.priority === 'normal' ? <span className="text-muted-foreground">Normal</span> : <PriorityTag priority={t.priority} />}</td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-xs text-muted-foreground">{personName(people, t.assignee_user_id)}</td>
                    <td className="px-1 py-1 text-right"><StatusMenu task={t} onEvent={(e) => void act.event(t, e)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {scope === 'done' && rows.length >= 200 && <p className="text-xs text-muted-foreground">Showing the 200 most recent.</p>}
      </div>

      <TaskDetailSheet
        task={openTask} open={!!openTask} onOpenChange={(o) => { if (!o) { setOpenId(null); requestAnimationFrame(() => rowRefs.current[cursor]?.focus()); } }}
        today={today} people={people}
        homeLabel={openTask ? [homeText(openTask), buyerName(openTask)].filter(Boolean).join(' · ') : undefined}
        onPatch={(t, p) => void act.patch(t, p)}
        onEvent={(t, e) => void act.event(t, e)}
        onDelete={(t) => { setOpenId(null); void act.remove(t); }}
        canDelete={openTask ? act.canDelete(openTask) : false}
      />
    </AdminLayout>
  );
}
