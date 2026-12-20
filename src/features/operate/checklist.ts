import type { Checklist, ChecklistItem } from '@/services/types';
import type { SpineState } from '@/ui/instruments';
import { clock } from './format';

/** A check counts towards arming once passed or skipped with a reason. */
const cleared = (i: ChecklistItem) => i.state === 'passed' || i.state === 'skipped';

export const passedCount = (c: Checklist) => c.items.filter((i) => i.state === 'passed').length;

/** Arming unlocks when every required check passes or is skipped (OPS-14). */
export const readyToArm = (c: Checklist) => c.items.every((i) => !i.required || cleared(i));

/** Next check needing the operator after `fromId`: failed first, then pending manual. */
function nextActive(items: ChecklistItem[], fromId: string | null): string | null {
  const from = items.findIndex((i) => i.id === fromId);
  const order = [...items.slice(from + 1), ...items.slice(0, from + 1)];
  const open = (i: ChecklistItem) =>
    i.state === 'failed' || (i.state === 'pending' && i.mode === 'manual');
  return order.find(open)?.id ?? null;
}

const update = (
  c: Checklist,
  id: string,
  patch: Partial<ChecklistItem>,
  now: number,
): Checklist => {
  const items = c.items.map((i) => (i.id === id ? { ...i, ...patch } : i));
  const activeId = nextActive(items, id);
  return {
    ...c,
    items: items.map((i) =>
      i.id === activeId && i.state === 'pending' ? { ...i, startedAt: now } : i,
    ),
    activeId,
  };
};

/** Operator confirms the active check (or its current step). */
export function markDone(c: Checklist, now: number): Checklist {
  const item = c.items.find((i) => i.id === c.activeId);
  if (!item || item.mode !== 'manual' || item.state !== 'pending') return c;
  if (item.steps && item.steps.current < item.steps.total) {
    const steps = { ...item.steps, current: item.steps.current + 1 };
    return { ...c, items: c.items.map((i) => (i.id === item.id ? { ...i, steps } : i)) };
  }
  return update(c, item.id, { state: 'passed', by: item.by ?? 'Operator' }, now);
}

/** Skips the active check with a reason; the caller logs it to the flight log. */
export function skipCheck(c: Checklist, reason: string, now: number): Checklist {
  if (!c.activeId || !reason.trim()) return c;
  return update(c, c.activeId, { state: 'skipped', skipReason: reason.trim() }, now);
}

/** Selecting an open check makes it the active one. */
export function activate(c: Checklist, id: string, now: number): Checklist {
  const item = c.items.find((i) => i.id === id);
  if (!item || cleared(item) || id === c.activeId) return c;
  return {
    ...c,
    activeId: id,
    items: c.items.map((i) => (i.id === id ? { ...i, startedAt: now } : i)),
  };
}

export interface ChecklistRow {
  key: string;
  number: string;
  state: SpineState;
  tone?: 'critical' | undefined;
  title: string;
  detail: string;
  facts?: { label: string; value: string }[] | undefined;
}

/** Rows shown before the "+N more" line (Figma 102:15901 shows 11). */
export const CHECKLIST_WINDOW = 11;

export function checklistRows(
  c: Checklist,
  now: number,
): { rows: ChecklistRow[]; more: string | null } {
  const all = c.items.map((i, n): ChecklistRow => {
    const number = String(n + 1).padStart(2, '0');
    const auto = (d: string | undefined) => (d ? `${d} · auto` : 'auto');
    if (i.id === c.activeId) {
      const facts = [
        ...(i.steps ? [{ label: 'STEP', value: `${i.steps.current} of ${i.steps.total}` }] : []),
        { label: 'BY', value: i.mode === 'auto' ? 'Auto' : (i.by ?? 'Operator') },
        ...(i.startedAt ? [{ label: 'TIME', value: clock((now - i.startedAt) / 1000) }] : []),
      ];
      return {
        key: i.id,
        number,
        state: 'active',
        title: i.title,
        detail: i.state === 'failed' ? auto(i.detail) : (i.detail ?? i.mode),
        facts,
      };
    }
    switch (i.state) {
      case 'passed':
        return {
          key: i.id,
          number,
          state: 'done',
          title: i.title,
          detail: i.mode === 'auto' ? auto(i.detail) : (i.detail ?? 'confirmed by operator'),
        };
      case 'skipped':
        return {
          key: i.id,
          number,
          state: 'done',
          title: i.title,
          detail: `skipped · ${i.skipReason ?? ''}`,
        };
      case 'failed':
        return {
          key: i.id,
          number,
          state: 'next',
          tone: 'critical',
          title: i.title,
          detail: auto(i.detail),
        };
      default:
        return {
          key: i.id,
          number,
          state: 'next',
          title: i.title,
          detail: i.waitingFor ? `auto when ${i.waitingFor}` : (i.detail ?? i.mode),
        };
    }
  });
  if (all.length <= CHECKLIST_WINDOW) return { rows: all, more: null };
  const rest = c.items.slice(CHECKLIST_WINDOW);
  return {
    rows: all.slice(0, CHECKLIST_WINDOW),
    more: `+${rest.length} more · ${rest.map((i) => i.short ?? i.title.toLowerCase()).join(', ')}`,
  };
}
