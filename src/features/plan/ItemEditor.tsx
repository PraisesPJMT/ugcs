import { useState } from 'react';
import { Button, Dropdown, InlineConfirm, MoreMenu, NumericField, Toggle } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { MissionItem, MissionItemKind } from '@/services/types';
import { ALT_RANGE, itemTitle } from './model';
import styles from './Plan.module.css';

const COMMANDS: { value: MissionItemKind; label: string }[] = [
  { value: 'waypoint', label: 'Waypoint (NAV_WAYPOINT)' },
  { value: 'loiter', label: 'Loiter time (NAV_LOITER_TIME)' },
  { value: 'takeoff', label: 'Takeoff (NAV_TAKEOFF)' },
  { value: 'land', label: 'Land (NAV_LAND)' },
  { value: 'rtl', label: 'Return to launch (NAV_RETURN_TO_LAUNCH)' },
  { value: 'roi', label: 'Region of interest (DO_SET_ROI)' },
  { value: 'change-speed', label: 'Change speed (DO_CHANGE_SPEED)' },
  { value: 'camera-trigger', label: 'Camera trigger (DO_SET_CAM_TRIGG_DIST)' },
];

/** Fixed-point coordinate with a thin space every three decimals: 51.507 214. */
const coord = (v: number) => {
  const [i, f = ''] = Math.abs(v).toFixed(6).split('.');
  return `${v < 0 ? '−' : ''}${i}.${f.slice(0, 3)} ${f.slice(3)}`;
};

export interface ItemEditorProps {
  item: MissionItem;
  onChange: (patch: Partial<MissionItem>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** Inserts a waypoint after this item (Item options menu). */
  onInsertAfter: () => void;
  /** Moves the item; omitted at that end of the list. */
  onMoveUp?: (() => void) | undefined;
  onMoveDown?: (() => void) | undefined;
}

type ItemAction = 'insert' | 'duplicate' | 'up' | 'down' | 'delete';

/**
 * Item editor (MIS-03 v2, Figma 78:3847), floating on the map. Fields follow
 * the command: position and altitude for navigation items, hold/radius where
 * the command takes them, speed override behind a toggle.
 */
export function ItemEditor({
  item: i,
  onChange,
  onDuplicate,
  onDelete,
  onInsertAfter,
  onMoveUp,
  onMoveDown,
}: ItemEditorProps) {
  const [confirm, setConfirm] = useState(false);
  const positional = i.lat !== undefined && i.lon !== undefined;
  const flies = positional && i.kind !== 'land';
  return (
    <section className={styles.editor} aria-label={`Item ${i.seq} editor`}>
      <header className={styles.editorHeader}>
        <span className="ugcs-type-title-pane-header">
          Item {i.seq} · {itemTitle(i.kind)}
        </span>
        <span className={cx(styles.subtle, 'ugcs-type-body-dense')}>MIS-03</span>
        <span className={styles.grow} />
        <MoreMenu<ItemAction>
          label="Item options"
          items={[
            { value: 'insert', label: 'Insert waypoint after' },
            { value: 'duplicate', label: 'Duplicate' },
            { value: 'up', label: 'Move up', disabled: !onMoveUp, divider: true },
            { value: 'down', label: 'Move down', disabled: !onMoveDown },
            { value: 'delete', label: 'Delete item…', divider: true },
          ]}
          onSelect={(a) => {
            if (a === 'insert') onInsertAfter();
            else if (a === 'duplicate') onDuplicate();
            else if (a === 'up') onMoveUp?.();
            else if (a === 'down') onMoveDown?.();
            else setConfirm(true);
          }}
        />
      </header>
      <div className={styles.editorBody}>
        <Dropdown
          label="Command"
          value={i.kind}
          options={COMMANDS}
          onChange={(kind) => onChange({ kind })}
        />
        {flies && (
          <div className={styles.pair}>
            <NumericField
              label="Altitude"
              value={i.alt ?? 0}
              unit="m"
              min={ALT_RANGE[0]}
              max={ALT_RANGE[1]}
              helper={`Range ${ALT_RANGE[0]} – ${ALT_RANGE[1]} m`}
              onChange={(alt) => onChange({ alt })}
            />
            <Dropdown
              label="Reference"
              value="home"
              options={[{ value: 'home', label: 'Relative to home' }]}
              onChange={() => undefined}
            />
          </div>
        )}
        {positional && (
          <div className={styles.pair}>
            <CoordField label="Latitude" value={i.lat ?? 0} onChange={(lat) => onChange({ lat })} />
            <CoordField
              label="Longitude"
              value={i.lon ?? 0}
              onChange={(lon) => onChange({ lon })}
            />
          </div>
        )}
        {(i.kind === 'waypoint' || i.kind === 'loiter') && (
          <div className={styles.pair}>
            <NumericField
              label="Hold time"
              value={i.holdS ?? 0}
              unit="s"
              min={0}
              precision={0}
              onChange={(holdS) => onChange({ holdS })}
            />
            <NumericField
              label={i.kind === 'loiter' ? 'Loiter radius' : 'Accept radius'}
              value={i.radiusM ?? 2}
              unit="m"
              min={0.5}
              step={0.5}
              onChange={(radiusM) => onChange({ radiusM })}
            />
          </div>
        )}
        {i.kind === 'waypoint' && (
          <>
            <Toggle
              label="Change speed at this item"
              on={i.speed !== undefined}
              onChange={(on) => onChange({ speed: on ? 8 : undefined })}
            />
            {i.speed !== undefined && (
              <NumericField
                label="Speed"
                value={i.speed}
                unit="m/s"
                min={1}
                max={20}
                step={0.5}
                onChange={(speed) => onChange({ speed })}
              />
            )}
          </>
        )}
        {i.kind === 'change-speed' && (
          <NumericField
            label="Speed"
            value={i.speed ?? 8}
            unit="m/s"
            min={1}
            max={20}
            step={0.5}
            onChange={(speed) => onChange({ speed })}
          />
        )}
        <div className={styles.pair}>
          <Button onClick={onDuplicate}>Duplicate</Button>
          <Button variant="destructive" onClick={() => setConfirm(true)}>
            Delete item
          </Button>
        </div>
        {confirm && (
          <InlineConfirm
            title={`Delete item ${i.seq}?`}
            consequence="Later items move up one. The vehicle keeps its copy until you upload."
            confirmLabel="Delete item"
            onConfirm={() => {
              setConfirm(false);
              onDelete();
            }}
            onCancel={() => setConfirm(false)}
          />
        )}
      </div>
    </section>
  );
}

/** Latitude/longitude entry: grouped readout, ±0.000 01° steps. */
function CoordField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <NumericField
      label={label}
      value={value}
      unit="°"
      step={0.00001}
      precision={6}
      format={coord}
      onChange={onChange}
    />
  );
}
