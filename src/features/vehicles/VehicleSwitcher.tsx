import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon, type VehicleIconName } from '@/ui/icons';
import { Button, InlineConfirm, SearchField } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { Telemetry, VehicleInfo } from '@/services/types';
import { switcherMeta } from './meta';
import styles from './VehicleSwitcher.module.css';

export interface VehicleSwitcherProps {
  vehicles: VehicleInfo[];
  telemetry: Record<string, Telemetry | undefined>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenRoster: () => void;
  onClose: () => void;
}

/** Right column second line: tether for tethered vehicles, else signal. */
function linkMeta(t: Telemetry | undefined): string {
  if (!t) return '—';
  if (t.extra?.tether) return 'tether';
  return `${t.link.rssiDbm < 0 ? '−' : ''}${Math.abs(t.link.rssiDbm)} dBm`;
}

/**
 * Vehicle switcher (GLB-08 v2, Figma 102:17230): searchable fleet popover under
 * the title-bar vehicle selector. Leaving an armed vehicle asks first (D-62).
 */
export function VehicleSwitcher({
  vehicles,
  telemetry,
  selectedId,
  onSelect,
  onOpenRoster,
  onClose,
}: VehicleSwitcherProps) {
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<VehicleInfo | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (!ref.current?.contains(el) && !el.closest('[aria-haspopup="listbox"]')) onClose();
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [onClose]);

  const current = vehicles.find((v) => v.id === selectedId);
  const currentT = current ? telemetry[current.id] : undefined;
  const needle = q.trim().toLowerCase();
  const shown = vehicles.filter(
    (v) => !needle || `${v.name} ${v.description} ${v.firmware}`.toLowerCase().includes(needle),
  );

  const choose = (v: VehicleInfo) => {
    if (v.id === selectedId) return onClose();
    if (currentT?.armed && currentT.link.state !== 'lost') return setPending(v);
    onSelect(v.id);
    onClose();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <div ref={ref} className={styles.popover} onKeyDown={onKey}>
      <div className={styles.search}>
        <SearchField
          value={q}
          onChange={setQ}
          placeholder="Search vehicles"
          shortcut="Ctrl K"
          label="Search vehicles"
        />
      </div>
      <div role="listbox" aria-label="Vehicles">
        {shown.map((v) => {
          const t = telemetry[v.id];
          const sel = v.id === selectedId;
          return (
            <div
              key={v.id}
              role="option"
              aria-selected={sel}
              tabIndex={0}
              className={cx(styles.row, sel && styles.selected)}
              onClick={() => choose(v)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && choose(v)}
            >
              <Icon name={`vehicle/${v.category as VehicleIconName}`} size="lg" />
              <span className={styles.main}>
                <span className={cx(styles.name, 'ugcs-type-body-emphasis')}>{v.name}</span>
                <span className={cx(styles.meta, 'ugcs-type-readout-xs')}>
                  {switcherMeta(v, t)}
                </span>
              </span>
              <span className={styles.side}>
                <span className={cx(styles.value, 'ugcs-type-readout-s')}>
                  {t?.battery ? `${Math.round(t.battery.pct)} %` : '—'}
                </span>
                <span className={cx(styles.meta, 'ugcs-type-readout-xs')}>{linkMeta(t)}</span>
              </span>
            </div>
          );
        })}
        {!shown.length && (
          <p className={cx(styles.empty, 'ugcs-type-body-default')}>No vehicle matches “{q}”.</p>
        )}
      </div>
      {pending && current && (
        <div className={styles.confirm}>
          <InlineConfirm
            title={`Switch to ${pending.name}?`}
            consequence={`${current.name} is armed and keeps running ${currentT?.mode ?? ''}. Its alerts still reach you.`}
            confirmLabel={`Switch to ${pending.name}`}
            onConfirm={() => {
              onSelect(pending.id);
              onClose();
            }}
            onCancel={() => setPending(null)}
          />
        </div>
      )}
      <div className={styles.footer}>
        <Button variant="ghost" size="sm" icon="map" onClick={onOpenRoster}>
          Open fleet roster
        </Button>
        <span className={cx(styles.meta, 'ugcs-type-readout-xs')}>Ctrl+1…9</span>
      </div>
    </div>
  );
}
