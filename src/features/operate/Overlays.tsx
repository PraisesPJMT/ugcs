import { useEffect, useRef, useState } from 'react';
import type { MapMouseEvent } from 'maplibre-gl';
import {
  Button,
  InlineConfirm,
  KeyValueList,
  Menu,
  Toast,
  ToastStack,
  type MenuItemDef,
} from '@/ui/primitives';
import { MapMarker, WaypointGlyph, distanceM, useMap } from '@/ui/map';
import { cx } from '@/ui/cx';
import { useAlertsStore } from '@/state/alerts';
import type { Mission, Telemetry, VehicleInfo } from '@/services/types';
import { MAP_REQUEST, isTyping, plain, type MapRequest } from '@/app/hotkeys';
import { dist } from './format';
import type { TileDetail } from './model';
import styles from './Operate.module.css';

/* ------------------------------------------------------- Mode selector OPS-09 */

export interface ModeSelectorProps {
  vehicle: VehicleInfo;
  telemetry: Telemetry;
  onSelect: (modeId: string) => void;
  onClose: () => void;
}

/**
 * Mode selector (OPS-09, Figma 76:14978): grouped, searchable; unavailable
 * modes stay listed with the reason. Anchored above the control bar's Mode chip.
 */
export function ModeSelector({ vehicle, telemetry, onSelect, onClose }: ModeSelectorProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [onClose]);
  const modes = vehicle.modes ?? [];
  return (
    <div ref={ref} className={styles.modeSelector}>
      <Menu
        aria-label={`Modes for ${vehicle.name}`}
        search={{ placeholder: 'Search modes', shortcut: 'Ctrl K' }}
        selected={modes.find((m) => m.id === telemetry.mode)?.id}
        items={modes.map((m) => ({
          value: m.id,
          label: m.label,
          group: m.group,
          disabled: !m.available,
          ...(m.reason ? { reason: m.reason } : {}),
        }))}
        onSelect={(id) => {
          onSelect(id);
          onClose();
        }}
        onClose={onClose}
      />
    </div>
  );
}

/* ------------------------------------------------------ More commands menu */

export type OverflowAction = 'mode' | 'map' | 'payload' | 'vehicle' | 'configure' | 'events';

/** "More commands" on the vehicle control bar: secondary actions, anchored above its right end. */
export function OverflowMenu({
  vehicle,
  onSelect,
  onClose,
}: {
  vehicle: VehicleInfo;
  onSelect: (a: OverflowAction) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (!ref.current?.contains(el) && !el.closest('[aria-label="More commands"]')) onClose();
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [onClose]);
  const items: MenuItemDef<OverflowAction>[] = [
    ...(vehicle.modes?.length
      ? [{ value: 'mode' as const, label: 'Change mode…', shortcut: 'M' }]
      : []),
    { value: 'map', label: 'Detach map', shortcut: 'Ctrl Shift M' },
    ...(vehicle.capabilities.includes('camera')
      ? [{ value: 'payload' as const, label: 'Payload window' }]
      : []),
    { value: 'vehicle', label: 'Vehicle details', divider: true },
    { value: 'configure', label: 'Configure' },
    { value: 'events', label: 'Event log' },
  ];
  return (
    <div ref={ref} className={styles.overflowMenu}>
      <Menu
        role="menu"
        aria-label={`More commands for ${vehicle.name}`}
        items={items}
        onSelect={(a) => {
          onClose();
          onSelect(a);
        }}
        onClose={onClose}
      />
    </div>
  );
}

/* ------------------------------------------------- Tile detail popover GLB-15 */

export function TileDetailPopover({
  detail,
  top,
  onAction,
  onClose,
}: {
  detail: TileDetail;
  /** Aligned with the tile's top edge (px within the stage). */
  top: number;
  onAction: (route: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onDoc = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (!ref.current?.contains(el) && !el.closest('[aria-haspopup="dialog"]')) onClose();
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [onClose]);
  return (
    <div
      ref={ref}
      className={cx(styles.overlay, styles.tileDetail)}
      style={{ top }}
      role="dialog"
      aria-label={detail.title}
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <span className="ugcs-type-title-pane-header">{detail.title}</span>
      <KeyValueList rows={detail.rows} />
      {detail.action && (
        <span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => detail.action && onAction(detail.action.route)}
          >
            {detail.action.label}
          </Button>
        </span>
      )}
    </div>
  );
}

/* --------------------------------- Map context menu OPS-16 + guided OPS-15 */

type MapAction = 'goto' | 'roi' | 'home' | 'insert' | 'measure' | 'copy';

export interface MapContextProps {
  vehicle: VehicleInfo;
  telemetry: Telemetry;
  mission: Mission | undefined;
  onGoto: (lngLat: [number, number]) => void;
  onRoi: (lngLat: [number, number]) => void;
  onSetHome: (lngLat: [number, number]) => void;
}

interface Pending {
  lngLat: [number, number];
  point: { x: number; y: number };
  step: 'menu' | 'confirm';
}

/**
 * Right-click on the map (OPS-16, Figma 76:14920) offers point commands; Go to
 * here opens the guided command confirm (OPS-15, 76:14946) beside the menu.
 */
export function MapContextLayer({
  vehicle,
  telemetry: t,
  mission,
  onGoto,
  onRoi,
  onSetHome,
}: MapContextProps) {
  const map = useMap();
  const [pending, setPending] = useState<Pending | null>(null);
  const [roi, setRoi] = useState<[number, number] | null>(null);
  const pushToast = useAlertsStore((s) => s.pushToast);
  const lost = t.link.state === 'lost';

  useEffect(() => {
    if (!map) return undefined;
    const open = (e: MapMouseEvent) => {
      e.preventDefault();
      setPending({ lngLat: [e.lngLat.lng, e.lngLat.lat], point: e.point, step: 'menu' });
    };
    const close = () => setPending(null);
    // G / Go to… (GLB-14, OPS-15): guided go-to on the point at the map centre.
    const guided = () => {
      if (lost) return;
      const c = map.getCenter();
      setPending({ lngLat: [c.lng, c.lat], point: map.project(c), step: 'confirm' });
    };
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.repeat || !plain(e) || e.shiftKey) return;
      if (e.code === 'KeyG') {
        e.preventDefault();
        guided();
      }
      if (e.key === 'Escape') close();
    };
    const onReq = (e: Event) => {
      if ((e as CustomEvent<MapRequest>).detail === 'goto') guided();
    };
    map.on('contextmenu', open);
    map.on('movestart', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener(MAP_REQUEST, onReq);
    return () => {
      map.off('contextmenu', open);
      map.off('movestart', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(MAP_REQUEST, onReq);
    };
  }, [map, lost]);

  const seq = mission?.currentSeq;
  const items = [
    { value: 'goto' as const, label: 'Go to here', shortcut: 'G', disabled: lost },
    { value: 'roi' as const, label: 'Point camera here (ROI)', shortcut: 'R', disabled: lost },
    { value: 'home' as const, label: 'Set home here', disabled: lost },
    ...(seq !== undefined
      ? [{ value: 'insert' as const, label: `Insert waypoint after ${seq}` }]
      : []),
    { value: 'measure' as const, label: 'Measure from vehicle', shortcut: 'M' },
    { value: 'copy' as const, label: 'Copy coordinates', shortcut: '⌘C', divider: true },
  ];

  const run = (a: MapAction) => {
    if (!pending) return;
    const ll = pending.lngLat;
    const d = distanceM([t.lon, t.lat], ll);
    switch (a) {
      case 'goto':
        setPending({ ...pending, step: 'confirm' });
        return;
      case 'roi':
        setRoi(ll);
        onRoi(ll);
        break;
      case 'home':
        onSetHome(ll);
        break;
      case 'measure':
        pushToast({ level: 'info', title: `${dist(d)} from ${vehicle.name}`, body: fmt(ll) });
        break;
      case 'copy':
        void navigator.clipboard?.writeText(fmt(ll)).catch(() => undefined);
        pushToast({ level: 'nominal', title: 'Coordinates copied', body: fmt(ll) });
        break;
      case 'insert':
        pushToast({ level: 'info', title: 'Insert waypoint', body: 'Edit the mission in Plan.' });
        break;
    }
    setPending(null);
  };

  const alt = Math.round(t.target.alt ?? t.altRel ?? 0);
  const d = pending ? distanceM([t.lon, t.lat], pending.lngLat) : 0;
  return (
    <>
      {roi && (
        <MapMarker lngLat={roi}>
          <WaypointGlyph type="roi" label="R" />
        </MapMarker>
      )}
      {pending && (
        <div
          className={styles.contextAnchor}
          style={{ left: pending.point.x, top: pending.point.y }}
        >
          <Menu
            aria-label="Map point commands"
            items={items}
            onSelect={run}
            onClose={() => setPending(null)}
          />
          {pending.step === 'confirm' && (
            <InlineConfirm
              title={`Go to this point at ${alt} m?`}
              consequence={`${vehicle.name} leaves the mission${
                seq !== undefined ? ` at item ${seq}` : ''
              } and flies ${dist(d)}. Resume from the Mission panel.`}
              confirmLabel="Go to point"
              onConfirm={() => {
                onGoto(pending.lngLat);
                setPending(null);
              }}
              onCancel={() => setPending(null)}
            />
          )}
        </div>
      )}
    </>
  );
}

const fmt = ([lon, lat]: [number, number]) => `${lat.toFixed(6)}, ${lon.toFixed(6)}`;

/* ------------------------------------------------------------- Toasts GLB-11 */

export function OperateToasts() {
  const toasts = useAlertsStore((s) => s.toasts);
  const dismiss = useAlertsStore((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <ToastStack className={styles.toasts}>
      {toasts.map((t) => (
        <Toast
          key={t.id}
          level={t.level}
          title={t.title}
          {...(t.body ? { body: t.body } : {})}
          onDismiss={() => dismiss(t.id)}
        />
      ))}
    </ToastStack>
  );
}
