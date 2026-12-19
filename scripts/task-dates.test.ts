// upgrade/tasks: Winnipeg dates, due chips, overdue and buckets (supabase/functions/_shared/taskDates.ts).
import { test, expect, describe } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  addDays, chipForDate, compareTasks, daysBetween, dueChipDate, formatDueDate, groupTasks, isDueToday, isOverdue,
  parseDateOnly, relativeDue, taskBucket, winnipegToday, WINNIPEG_OFFSET_MINUTES,
} from '../supabase/functions/_shared/taskDates';
import * as viaMachine from '../src/lib/tasks/taskMachine';

describe('winnipegToday (fixed UTC-5)', () => {
  test('offset is -05:00 all year', () => {
    expect(WINNIPEG_OFFSET_MINUTES).toBe(-300);
  });
  test('the date flips at 05:00 UTC, summer and winter alike', () => {
    expect(winnipegToday(new Date('2026-12-19T04:59:59Z'))).toBe('2026-12-18');
    expect(winnipegToday(new Date('2026-12-19T05:00:00Z'))).toBe('2026-12-19');
    expect(winnipegToday(new Date('2027-07-01T04:59:00Z'))).toBe('2027-06-30');
    expect(winnipegToday(new Date('2027-07-01T05:00:00Z'))).toBe('2027-07-01');
  });
  test('12:00 UTC (the digest run) is 07:00 the same day in Winnipeg', () => {
    expect(winnipegToday(new Date('2026-12-21T12:00:00Z'))).toBe('2026-12-21');
  });
  test('does not depend on the process time zone', () => {
    const src = readFileSync(join(import.meta.dir, '../supabase/functions/_shared/taskDates.ts'), 'utf8');
    const code = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(code).not.toMatch(/getHours|getDate\(\)|getDay\(\)|toLocale|Intl\.|timeZone/);
    expect(code).not.toMatch(/^import /m);
  });
});

describe('calendar arithmetic', () => {
  test('parseDateOnly rejects impossible dates', () => {
    expect(parseDateOnly('2026-02-30')).toBeNull();
    expect(parseDateOnly('2026-13-01')).toBeNull();
    expect(parseDateOnly('soon')).toBeNull();
    expect(parseDateOnly(null)).toBeNull();
    expect(parseDateOnly('2026-12-19')).toBe(Date.UTC(2026, 11, 19));
  });
  test('addDays crosses months and years; daysBetween is signed', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-19', '2026-12-25')).toBe(6);
    expect(daysBetween('2026-12-25', '2026-12-19')).toBe(-6);
    expect(daysBetween('x', '2026-12-19')).toBeNull();
    expect(() => addDays('nope', 1)).toThrow();
  });
});

describe('due chips', () => {
  test('Today / Tomorrow', () => {
    expect(dueChipDate('today', '2026-12-19')).toBe('2026-12-19');
    expect(dueChipDate('tomorrow', '2026-12-31')).toBe('2027-01-01');
  });
  test('Next week is the next Monday from every weekday (a Monday goes a full week on)', () => {
    // 2026-12-21 is a Monday.
    const cases: Array<[string, string]> = [
      ['2026-12-20', '2026-12-21'], // Sun
      ['2026-12-21', '2026-12-28'], // Mon
      ['2026-12-22', '2026-12-28'], // Tue
      ['2026-12-23', '2026-12-28'], // Wed
      ['2026-12-24', '2026-12-28'], // Thu
      ['2026-12-25', '2026-12-28'], // Fri
      ['2026-12-26', '2026-12-28'], // Sat
    ];
    for (const [today, monday] of cases) {
      expect(dueChipDate('next_week', today)).toBe(monday);
      expect(new Date(`${monday}T00:00:00Z`).getUTCDay()).toBe(1);
    }
  });
  test('chipForDate maps a date back to its chip', () => {
    expect(chipForDate('2026-12-19', '2026-12-19')).toBe('today');
    expect(chipForDate('2026-12-20', '2026-12-19')).toBe('tomorrow');
    expect(chipForDate('2026-12-21', '2026-12-19')).toBe('next_week');
    expect(chipForDate('2027-03-01', '2026-12-19')).toBeNull();
    expect(chipForDate(null, '2026-12-19')).toBeNull();
  });
});

describe('overdue and buckets', () => {
  const today = '2026-12-19';
  const t = (status: string, due_date: string | null, extra: Record<string, unknown> = {}) => ({ status, due_date, ...extra });
  test('isOverdue: active and due before today; due today is not overdue', () => {
    expect(isOverdue(t('open', '2026-12-18'), today)).toBe(true);
    expect(isOverdue(t('waiting_buyer', '2026-11-01'), today)).toBe(true);
    expect(isOverdue(t('open', today), today)).toBe(false);
    expect(isOverdue(t('open', null), today)).toBe(false);
    expect(isOverdue(t('done', '2026-12-01'), today)).toBe(false);
    expect(isOverdue(t('cancelled', '2026-12-01'), today)).toBe(false);
    expect(isDueToday(t('open', today), today)).toBe(true);
    expect(isDueToday(t('done', today), today)).toBe(false);
  });
  test('taskBucket', () => {
    expect(taskBucket(t('open', '2026-12-18'), today)).toBe('overdue');
    expect(taskBucket(t('open', today), today)).toBe('today');
    expect(taskBucket(t('waiting_office', '2026-12-20'), today)).toBe('upcoming');
    expect(taskBucket(t('open', null), today)).toBe('no_date');
    expect(taskBucket(t('done', '2026-12-18'), today)).toBe('done');
    expect(taskBucket(t('cancelled', null), today)).toBe('done');
  });
  test('groupTasks sorts by due date, then priority, then age; Done newest first', () => {
    const rows = [
      { id: 'a', ...t('open', '2026-12-22'), priority: 'normal', created_at: '1' },
      { id: 'b', ...t('open', '2026-12-22'), priority: 'urgent', created_at: '2' },
      { id: 'c', ...t('open', '2026-12-20'), priority: 'normal', created_at: '3' },
      { id: 'd', ...t('done', null), completed_at: '2026-12-01T00:00:00Z' },
      { id: 'e', ...t('cancelled', null), updated_at: '2026-12-10T00:00:00Z' },
      { id: 'f', ...t('open', null), priority: 'high', created_at: '4' },
    ];
    const g = groupTasks(rows, today);
    expect(g.upcoming.map((r) => r.id)).toEqual(['c', 'b', 'a']);
    expect(g.done.map((r) => r.id)).toEqual(['e', 'd']);
    expect(g.no_date.map((r) => r.id)).toEqual(['f']);
    expect(g.overdue).toEqual([]);
    expect(compareTasks(rows[0], rows[0])).toBe(0);
  });
});

describe('labels', () => {
  test('relativeDue', () => {
    expect(relativeDue('2026-12-19', '2026-12-19')).toBe('Today');
    expect(relativeDue('2026-12-20', '2026-12-19')).toBe('Tomorrow');
    expect(relativeDue('2026-12-18', '2026-12-19')).toBe('Yesterday');
    expect(relativeDue('2026-12-24', '2026-12-19')).toBe('In 5 days');
    expect(relativeDue('2026-12-09', '2026-12-19')).toBe('10 days ago');
  });
  test('formatDueDate adds the year only when it differs', () => {
    expect(formatDueDate('2026-12-21', '2026-12-19')).toBe('Mon, Dec 21');
    expect(formatDueDate('2027-01-04', '2026-12-19')).toBe('Mon, Jan 4, 2027');
    expect(formatDueDate('bad')).toBe('');
  });
  test('taskMachine re-exports the date helpers (one import for the UI)', () => {
    expect(viaMachine.isOverdue).toBe(isOverdue);
    expect(viaMachine.dueChipDate).toBe(dueChipDate);
    expect(viaMachine.winnipegToday).toBe(winnipegToday);
  });
});
