import type { Alert, SessionEvent } from '@/services/types';

export type Filter = 'active' | 'acknowledged' | 'all';

export const RANK = { advisory: 0, caution: 1, warning: 2, critical: 3 } as const;

interface Row {
  key: string;
  time: number;
  title: string;
  detail: string;
  tone?: Alert['level'] | undefined;
}

const alertRow = (a: Alert): Row => ({
  key: `a-${a.id}`,
  time: a.time,
  title: a.summary ?? a.message,
  detail: `${a.detail ? `${a.detail} · ` : ''}${a.acknowledged ? 'acknowledged' : 'unacknowledged'}`,
  tone: a.level,
});

const eventRow = (e: SessionEvent): Row => ({
  key: `e-${e.id}`,
  time: e.time,
  title: e.title,
  detail: e.detail,
});

/**
 * Rows for a filter: alerts on top (most severe, then newest), then the
 * session log, newest first. Active shows open alerts plus the session log
 * (Figma 102:16839); Acknowledged only acknowledged alerts.
 */
export function alertCentreRows(alerts: Alert[], events: SessionEvent[], filter: Filter): Row[] {
  const sorted = [...alerts].sort((a, b) => RANK[b.level] - RANK[a.level] || b.time - a.time);
  const log = [...events].sort((a, b) => b.time - a.time).map(eventRow);
  if (filter === 'acknowledged') return sorted.filter((a) => a.acknowledged).map(alertRow);
  return [...sorted.map(alertRow), ...log];
}
