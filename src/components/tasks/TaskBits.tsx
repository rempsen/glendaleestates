// Shared pieces for follow-up tasks (console TasksPanel and /admin/tasks): due label, priority / status words, the
// status menu driven by the task machine, the due-date picker (chips + calendar), the assignee select and the task
// detail sheet. Words first, colour second (DESIGN.md): "Overdue" is always written, never only red.
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, Eye } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  allowedTaskEvents, DUE_CHIPS, dueChipDate, EVENT_LABELS, formatDueDate, isOverdue, PRIORITY_LABELS, relativeDue,
  STATUS_LABELS, TASK_PRIORITIES, type DueChip, type TaskEventType, type TaskPriority,
} from '@/lib/tasks/taskMachine';
import type { FollowUpTask, TaskPatch } from '@/lib/tasks/tasksApi';
import { TASK_TITLE_MAX } from '@/lib/tasks/tasksApi';

import type { TaskPerson } from '@/lib/tasks/taskPeople';
export type { TaskPerson } from '@/lib/tasks/taskPeople';
export interface TaskLineOption { id: string; label: string }

export const UNASSIGNED = '__unassigned__';
export const NO_LINE = '__none__';


/** "Overdue · Fri, Dec 18" / "Today" / "Tomorrow · Tue, Dec 22" / "No date". */
export function DueLabel({ task, today, className }: { task: Pick<FollowUpTask, 'due_date' | 'status'>; today: string; className?: string }) {
  if (!task.due_date) return <span className={cn('text-muted-foreground', className)}>No date</span>;
  const late = isOverdue(task, today);
  const rel = relativeDue(task.due_date, today);
  const date = formatDueDate(task.due_date, today);
  return (
    <span className={cn('tabular-nums', late ? 'font-medium text-destructive' : 'text-muted-foreground', className)}>
      {late ? `Overdue · ${date}` : rel === 'Today' || rel === 'Tomorrow' ? `${rel} · ${date}` : date}
    </span>
  );
}

export function PriorityTag({ priority }: { priority: TaskPriority }) {
  if (priority === 'normal') return null;
  return (
    <span className={cn(
      'rounded border px-1.5 text-xs font-medium leading-5',
      priority === 'urgent' ? 'border-destructive/40 text-destructive' : 'border-border text-foreground',
    )}>
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

/** Status word with a menu of the moves the task machine allows from it. */
export function StatusMenu({ task, onEvent, disabled }: { task: FollowUpTask; onEvent: (e: TaskEventType) => void; disabled?: boolean }) {
  const events = allowedTaskEvents(task.status);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs font-medium text-muted-foreground" aria-label={`Status: ${STATUS_LABELS[task.status]}. Change status`}>
          {STATUS_LABELS[task.status]}
          <ChevronDown className="h-3 w-3" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Move to</DropdownMenuLabel>
        {events.map((e, i) => (
          <div key={e}>
            {e === 'CANCEL' && i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={() => onEvent(e)} className={e === 'CANCEL' ? 'text-destructive focus:text-destructive' : undefined}>
              {EVENT_LABELS[e]}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const toLocalDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fromLocalDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Today / Tomorrow / Next week chips, a calendar for any other day, and Clear. */
export function DuePicker({ value, today, onChange, disabled, compact }: {
  value: string | null; today: string; onChange: (d: string | null) => void; disabled?: boolean; compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const chipDates = useMemo(() => DUE_CHIPS.map((c) => ({ ...c, date: dueChipDate(c.chip, today) })), [today]);
  const picked = value && !chipDates.some((c) => c.date === value) ? value : null;
  const chip = (c: { chip: DueChip; label: string; date: string }) => {
    const on = value === c.date;
    return (
      <button
        key={c.chip} type="button" disabled={disabled} aria-pressed={on}
        title={formatDueDate(c.date, today)}
        onClick={() => onChange(on ? null : c.date)}
        className={cn(
          'h-7 rounded-full border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
          on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted',
        )}
      >
        {c.label}
      </button>
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Due date">
      {chipDates.map(chip)}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button" disabled={disabled} aria-pressed={!!picked}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
              picked ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted',
            )}
            aria-label={picked ? `Due ${formatDueDate(picked, today)}. Pick another date` : 'Pick a due date'}
          >
            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            {picked ? formatDueDate(picked, today) : compact ? 'Pick' : 'Pick date'}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={value ? toLocalDate(value) : undefined}
            defaultMonth={value ? toLocalDate(value) : toLocalDate(today)}
            onSelect={(d) => { if (d) { onChange(fromLocalDate(d)); setOpen(false); } }}
            initialFocus
          />
          {value && (
            <div className="border-t p-2">
              <Button variant="ghost" size="sm" className="w-full" onClick={() => { onChange(null); setOpen(false); }}>No due date</Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function AssigneeSelect({ value, people, onChange, disabled, className, id }: {
  value: string | null; people: readonly TaskPerson[]; onChange: (v: string | null) => void; disabled?: boolean; className?: string; id?: string;
}) {
  const known = !value || people.some((p) => p.user_id === value);
  return (
    <Select value={value ?? UNASSIGNED} onValueChange={(v) => onChange(v === UNASSIGNED ? null : v)} disabled={disabled}>
      <SelectTrigger id={id} className={cn('h-8 text-sm', className)} aria-label="Assignee"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
        {!known && value && <SelectItem value={value}>Former staff</SelectItem>}
        {people.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{p.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function PrioritySelect({ value, onChange, disabled, className, id }: {
  value: TaskPriority; onChange: (v: TaskPriority) => void; disabled?: boolean; className?: string; id?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as TaskPriority)} disabled={disabled}>
      <SelectTrigger id={id} className={cn('h-8 text-sm', className)} aria-label="Priority"><SelectValue /></SelectTrigger>
      <SelectContent>
        {TASK_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{PRIORITY_LABELS[p]}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function ClientVisibleMark() {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Eye className="h-3 w-3" aria-hidden /> Shown to buyer
    </span>
  );
}

/** Side panel to edit one task. Text fields save on blur / Enter; selects and switches save on change. */
export function TaskDetailSheet({
  task, open, onOpenChange, today, people, lines, onPatch, onEvent, onDelete, canDelete, homeLabel,
}: {
  task: FollowUpTask | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  today: string;
  people: readonly TaskPerson[];
  lines?: readonly TaskLineOption[];
  onPatch: (t: FollowUpTask, p: TaskPatch) => void;
  onEvent: (t: FollowUpTask, e: TaskEventType) => void;
  onDelete?: (t: FollowUpTask) => void;
  canDelete: boolean;
  homeLabel?: string;
}) {
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  useEffect(() => { setTitle(task?.title ?? ''); setDetails(task?.details ?? ''); }, [task?.id, task?.title, task?.details]);
  if (!task) return null;
  const saveTitle = () => { const t = title.replace(/\s+/g, ' ').trim(); if (!t) { setTitle(task.title); return; } if (t !== task.title) onPatch(task, { title: t }); };
  const saveDetails = () => { if ((details.trim() || null) !== (task.details ?? null)) onPatch(task, { details }); };
  const lineKnown = !task.quote_line_id || lines?.some((l) => l.id === task.quote_line_id);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Task</SheetTitle>
          <SheetDescription>{homeLabel ?? 'Changes save as you go.'}</SheetDescription>
        </SheetHeader>
        <div className="mt-6 grid gap-5">
          <div className="grid gap-1.5">
            <Label htmlFor="task-title">Title</Label>
            <Input
              id="task-title" value={title} maxLength={TASK_TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveTitle(); } }}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="task-details">Details <span className="font-normal text-muted-foreground">(staff only)</span></Label>
            <Textarea id="task-details" rows={4} value={details} onChange={(e) => setDetails(e.target.value)} onBlur={saveDetails} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="task-assignee">Assignee</Label>
              <AssigneeSelect id="task-assignee" value={task.assignee_user_id} people={people} onChange={(v) => onPatch(task, { assignee_user_id: v })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-priority">Priority</Label>
              <PrioritySelect id="task-priority" value={task.priority} onChange={(v) => onPatch(task, { priority: v })} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Due</span>
            <DuePicker value={task.due_date} today={today} onChange={(d) => onPatch(task, { due_date: d })} />
            <DueLabel task={task} today={today} className="text-xs" />
          </div>
          {lines && (
            <div className="grid gap-1.5">
              <Label htmlFor="task-line">Quote line</Label>
              <Select value={task.quote_line_id ?? NO_LINE} onValueChange={(v) => onPatch(task, { quote_line_id: v === NO_LINE ? null : v })}>
                <SelectTrigger id="task-line" className="h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LINE}>Not linked</SelectItem>
                  {!lineKnown && task.quote_line_id && <SelectItem value={task.quote_line_id}>Removed line</SelectItem>}
                  {lines.map((l) => <SelectItem key={l.id} value={l.id}>{l.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-start justify-between gap-4 rounded-md border p-3">
            <div>
              <Label htmlFor="task-client" className="font-medium">Show to buyer</Label>
              <p className="text-xs text-muted-foreground">The title can print as an open question on the buyer's quote. Details never do.</p>
            </div>
            <Switch id="task-client" checked={task.client_visible} onCheckedChange={(v) => onPatch(task, { client_visible: v })} />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            <span className="mr-auto text-sm text-muted-foreground">{STATUS_LABELS[task.status]}</span>
            {allowedTaskEvents(task.status).filter((e) => e !== 'CANCEL').map((e) => (
              <Button key={e} size="sm" variant={e === 'COMPLETE' ? 'default' : 'outline'} onClick={() => onEvent(task, e)}>{EVENT_LABELS[e]}</Button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            {allowedTaskEvents(task.status).includes('CANCEL')
              ? <Button size="sm" variant="ghost" onClick={() => onEvent(task, 'CANCEL')}>Cancel task</Button>
              : <span />}
            {onDelete && (
              <Button
                size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={!canDelete}
                title={canDelete ? undefined : 'Only the person who created this task, or an admin, can delete it'}
                onClick={() => onDelete(task)}
              >
                Delete
              </Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
