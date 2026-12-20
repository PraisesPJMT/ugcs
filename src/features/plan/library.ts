import type { LibraryEntry, VehicleCategory } from '@/services/types';
import { clockNow } from '@/services/clock';

export interface LibraryFilter {
  query: string;
  kind: 'all' | 'mission' | 'template';
  category: 'any' | VehicleCategory;
  sort: 'modified' | 'name' | 'distance';
}

export function filterLibrary(entries: LibraryEntry[], f: LibraryFilter): LibraryEntry[] {
  const q = f.query.trim().toLowerCase();
  return entries
    .filter((e) => f.kind === 'all' || e.kind === f.kind)
    .filter((e) => f.category === 'any' || e.category === f.category)
    .filter((e) => !q || `${e.name} ${e.pattern}`.toLowerCase().includes(q))
    .sort((a, b) =>
      f.sort === 'name'
        ? a.name.localeCompare(b.name)
        : f.sort === 'distance'
          ? (b.distM ?? -1) - (a.distM ?? -1)
          : b.modifiedAt - a.modifiedAt,
    );
}

export function libraryStats(entries: LibraryEntry[]) {
  const missions = entries.filter((e) => e.kind === 'mission');
  const templates = entries.filter((e) => e.kind === 'template');
  return {
    missions: missions.length,
    usedThisWeek: missions.filter((e) => e.usedThisWeek).length,
    onVehicles: entries.filter((e) => e.status.kind === 'on-vehicle').length,
    modified: entries.filter((e) => e.status.kind === 'modified').length,
    templates: templates.length,
    templateKinds:
      [
        ...new Set(templates.map((t) => t.pattern.replace(/^Template( · )?/, '') || 'general')),
      ].join(' · ') || '—',
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 86_400_000;

/** "Today 09:12" · "Yesterday" · "4 Dec", relative to `now` (UTC). */
export function modifiedLabel(at: number, now = clockNow()): string {
  const day = (ms: number) => Math.floor(ms / DAY);
  const d = new Date(at);
  if (day(at) === day(now)) {
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return `Today ${hh}:${mm}`;
  }
  if (day(at) === day(now) - 1) return 'Yesterday';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()] ?? ''}`;
}
