import type { LogEvent, LogLevel } from '@/services/types';
import type { StatusBadgeProps } from '@/ui/primitives';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** "08:36" (UTC). */
export function hhmm(t: number): string {
  const d = new Date(t);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "08:40:58", or "08:40:58.212" with milliseconds. */
export function hms(t: number, ms = false): string {
  const d = new Date(t);
  const base = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  return ms ? `${base}.${pad(d.getUTCMilliseconds(), 3)}` : base;
}

/** Level badge: status level for the glyph and the word shown (Figma 107:3501). */
export const LEVEL: Record<LogLevel, { level: StatusBadgeProps['level']; text: string }> = {
  critical: { level: 'critical', text: 'Critical' },
  warning: { level: 'warning', text: 'Warning' },
  caution: { level: 'caution', text: 'Caution' },
  advisory: { level: 'advisory', text: 'Advisory' },
  info: { level: 'info', text: 'Info' },
  command: { level: 'info', text: 'Command' },
  ack: { level: 'nominal', text: 'Ack' },
  stale: { level: 'unknown', text: 'Stale' },
  done: { level: 'nominal', text: 'Done' },
  link: { level: 'nominal', text: 'Link' },
};

const ALERT_LEVELS: LogLevel[] = ['critical', 'warning', 'caution', 'advisory'];

export interface LogFilter {
  query: string;
  kind: 'all' | 'commands' | 'alerts';
}

export function filterLog(events: LogEvent[], f: LogFilter): LogEvent[] {
  const q = f.query.trim().toLowerCase();
  return events
    .filter((e) =>
      f.kind === 'commands'
        ? e.level === 'command' || e.level === 'ack'
        : f.kind === 'alerts'
          ? ALERT_LEVELS.includes(e.level)
          : true,
    )
    .filter((e) => !q || `${e.source} ${e.text} ${e.command ?? ''}`.toLowerCase().includes(q))
    .sort((a, b) => b.time - a.time);
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Event log as CSV (Export CSV). */
export function logCsv(events: LogEvent[]): string {
  const rows = events.map((e) =>
    [hms(e.time, true), LEVEL[e.level].text, e.source, e.text, e.command ?? '', e.result ?? '']
      .map(csvCell)
      .join(','),
  );
  return ['time,level,source,event,command,result', ...rows].join('\n') + '\n';
}

/** Built sections; the rest of the list is shown but not available yet. */
export const diagnosticsSection = (sub: string | undefined): 'overview' | 'events' =>
  sub === 'events' ? 'events' : 'overview';
