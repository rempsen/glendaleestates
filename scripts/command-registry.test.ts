// Console upgrade: the Cmd/Ctrl-K command registry and shortcut helpers.
import { test, expect, describe } from 'bun:test';
import {
  createCommandRegistry, groupActions, shortcutKeys, matchesShortcut, isMacPlatform, ADD_TASK_EVENT, type CommandAction,
} from '../src/lib/commandRegistry';

const act = (id: string, over: Partial<CommandAction> = {}): CommandAction => ({ id, title: id, run: () => {}, ...over });
const key = (k: string, o: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
  ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...o });

describe('registry', () => {
  test('register / list / unregister, and subscribers hear each change', () => {
    const r = createCommandRegistry();
    let calls = 0;
    const off = r.subscribe(() => { calls++; });
    const un = r.register(act('a'));
    r.register(act('b'));
    expect(r.list().map((a) => a.id)).toEqual(['a', 'b']);
    un();
    expect(r.list().map((a) => a.id)).toEqual(['b']);
    r.unregister('b');
    r.unregister('missing');
    expect(r.list()).toEqual([]);
    expect(calls).toBe(4);
    off();
    r.register(act('c'));
    expect(calls).toBe(4);
  });
  test('same id replaces in place; a stale unregister does not remove the replacement', () => {
    const r = createCommandRegistry();
    const first = r.register(act('a', { title: 'One' }));
    r.register(act('x'));
    r.register(act('a', { title: 'Two' }));
    expect(r.list().map((a) => a.title)).toEqual(['Two', 'x']);
    first();
    expect(r.get('a')?.title).toBe('Two');
  });
  test('registerAll returns one cleanup', () => {
    const r = createCommandRegistry();
    const off = r.registerAll([act('a'), act('b')]);
    expect(r.list()).toHaveLength(2);
    off();
    expect(r.list()).toHaveLength(0);
  });
  test('run executes enabled actions only', () => {
    const r = createCommandRegistry();
    let ran = 0;
    r.register(act('go', { run: () => { ran++; } }));
    r.register(act('no', { disabled: true, run: () => { ran += 10; } }));
    expect(r.run('go')).toBe(true);
    expect(r.run('no')).toBe(false);
    expect(r.run('missing')).toBe(false);
    expect(ran).toBe(1);
  });
  test('groupActions keeps first-seen group order with an Actions default', () => {
    const g = groupActions([act('a', { group: 'Quote' }), act('b'), act('c', { group: 'Quote' })]);
    expect(g.map((x) => [x.group, x.actions.map((a) => a.id)])).toEqual([['Quote', ['a', 'c']], ['Actions', ['b']]]);
  });
});

describe('shortcuts', () => {
  test('shortcutKeys per platform', () => {
    expect(shortcutKeys('mod+k', true)).toEqual(['⌘', 'K']);
    expect(shortcutKeys('mod+shift+enter', false)).toEqual(['Ctrl', 'Shift', 'Enter']);
    expect(shortcutKeys('n', true)).toEqual(['N']);
  });
  test('matchesShortcut', () => {
    expect(matchesShortcut(key('k', { metaKey: true }), 'mod+k', true)).toBe(true);
    expect(matchesShortcut(key('K', { ctrlKey: true }), 'mod+k', false)).toBe(true);
    expect(matchesShortcut(key('k', { ctrlKey: true }), 'mod+k', true)).toBe(false);
    expect(matchesShortcut(key('k', { metaKey: true, shiftKey: true }), 'mod+k', true)).toBe(false);
    expect(matchesShortcut(key('Enter', { metaKey: true }), 'mod+enter', true)).toBe(true);
    expect(matchesShortcut(key('k'), 'mod+k', false)).toBe(false);
  });
  test('platform and task event name', () => {
    expect(isMacPlatform('MacIntel')).toBe(true);
    expect(isMacPlatform('Win32')).toBe(false);
    expect(isMacPlatform(undefined)).toBe(false);
    expect(ADD_TASK_EVENT).toBe('console:add-task');
  });
});

describe('palette search', () => {
  test('textMatches: every word must start a word', () => {
    const { textMatches, actionMatches } = require('../src/lib/commandRegistry');
    expect(textMatches(['Download staff PDF'], 'down pdf')).toBe(true);
    expect(textMatches(['Download staff PDF'], 'own')).toBe(false);
    expect(textMatches(['Pricing queue'], '')).toBe(true);
    expect(textMatches(['Add task', 'follow up'], 'follow')).toBe(true);
    expect(actionMatches({ id: 'x', title: 'Add note', keywords: ['timeline'], run: () => {} }, 'time')).toBe(true);
  });
});
