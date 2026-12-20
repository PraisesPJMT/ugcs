import type { VehicleInfo } from '@/services/types';

export interface ShortcutRow {
  label: string;
  keys: string[];
}
export interface ShortcutGroup {
  title: string;
  rows: ShortcutRow[];
}

const has = (v: VehicleInfo | null, cap: string) =>
  !!v && (v.capabilities as readonly string[]).includes(cap);

/**
 * Shortcut reference content (GLB-14 v2, Figma 102:17849). Capability-driven:
 * rows for commands the vehicle lacks are left out.
 */
export function shortcutGroups(v: VehicleInfo | null): ShortcutGroup[] {
  const operate: ShortcutRow[] = [
    { label: 'Follow vehicle', keys: ['F'] },
    { label: 'Centre on home', keys: ['H'] },
    { label: 'Detach map', keys: ['Ctrl', 'Shift', 'M'] },
  ];
  if (v?.modes?.length) operate.push({ label: 'Mode selector', keys: ['M'] });
  if (has(v, 'cmd.goto')) operate.push({ label: 'Guided go-to', keys: ['G'] });
  if (has(v, 'cmd.hold')) operate.push({ label: 'Hold position', keys: ['Ctrl', 'Shift', 'H'] });

  const safety: ShortcutRow[] = [];
  if (has(v, 'cmd.rtl')) safety.push({ label: 'Return to launch', keys: ['Ctrl', 'R', 'hold'] });
  if (has(v, 'cmd.land')) safety.push({ label: 'Land', keys: ['Ctrl', 'L', 'hold'] });
  if (has(v, 'cmd.arm')) safety.push({ label: 'Disarm', keys: ['Ctrl', 'D', 'hold'] });
  safety.push({ label: 'Emergency stop', keys: ['Ctrl', 'Shift', 'E', 'hold'] });

  return [
    {
      title: 'Global',
      rows: [
        { label: 'Switch workspace', keys: ['Ctrl', '1…8'] },
        { label: 'Next vehicle', keys: ['Ctrl', 'Tab'] },
        { label: 'Alert centre', keys: ['Ctrl', '.'] },
        { label: 'Acknowledge alert', keys: ['Space'] },
        { label: 'This reference', keys: ['?'] },
      ],
    },
    { title: 'Operate', rows: operate },
    { title: 'Safety · hold to confirm', rows: safety },
  ];
}
