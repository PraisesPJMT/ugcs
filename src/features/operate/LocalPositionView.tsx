import { useState } from 'react';
import { Icon } from '@/ui/icons';
import { MapControlGroup, VehicleMarker } from '@/ui/map';
import { InlineMessage, SegmentedControl, StatePanel } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { DiveLog, Telemetry, VehicleInfo } from '@/services/types';
import styles from './Operate.module.css';

export interface LocalPositionViewProps {
  vehicle: VehicleInfo;
  telemetry: Telemetry;
  log: DiveLog | undefined;
  width: number;
  height: number;
}

type View = 'local' | 'map' | 'sonar';

/** Default scale: 40 px per metre with a 1 m grid (Figma 77:14832). */
const BASE_PX_PER_M = 40;

/**
 * Local position view (OPS-04, Figma 77:14130): shown instead of the map when
 * the vehicle has no global position. Dive start is the origin; the trail,
 * estimated tether and commanded heading are drawn in the DVL frame, north up.
 */
export function LocalPositionView({
  vehicle,
  telemetry: t,
  log,
  width: w,
  height: h,
}: LocalPositionViewProps) {
  const [view, setView] = useState<View>('local');
  const [zoom, setZoom] = useState(1);
  const ppm = BASE_PX_PER_M * zoom;
  // Origin sits right of and below centre, clear of the vitals and the instruments.
  const ox = Math.round(w / 2 + 124);
  const oy = Math.round(h / 2 + 80);
  const toPx = ([x, y]: readonly [number, number]): [number, number] => [
    ox + x * ppm,
    oy - y * ppm,
  ];
  const local = t.extra?.local;
  const lost = t.link.state === 'lost';

  const grid: string[] = [];
  const step = ppm >= 20 ? ppm : ppm * 5;
  for (let x = ox % step; x <= w; x += step) grid.push(`M${x} 0V${h}`);
  for (let y = oy % step; y <= h; y += step) grid.push(`M0 ${y}H${w}`);

  const trail = log?.trail.map(toPx) ?? [];
  const v = local ? toPx([local.x, local.y]) : null;
  let tether: string | null = null;
  let commanded: string | null = null;
  if (v) {
    const dx = v[0] - ox;
    const dy = v[1] - oy;
    // Catenary-ish estimate (Figma 77:14838): leaves the start steeply, arrives flat.
    tether = `M${ox} ${oy}C${ox + dx * 0.593} ${oy + dy * 0.2} ${ox + dx * 0.926} ${oy + dy * 0.533} ${v[0]} ${v[1]}`;
    const hdg = t.target.heading;
    if (hdg !== null) {
      const r = (hdg * Math.PI) / 180;
      commanded = `M${v[0]} ${v[1]}L${v[0] + Math.sin(r) * 125} ${v[1] - Math.cos(r) * 125}`;
    }
  }

  return (
    <div className={styles.localView} role="region" aria-label="Local position view">
      {view === 'local' ? (
        <svg className={styles.localSvg} width={w} height={h} aria-hidden>
          <path className={styles.localGrid} d={grid.join('')} />
          <path className={styles.localAxes} d={`M${ox} 0V${h}M0 ${oy}H${w}`} />
          {trail.length > 1 && (
            <polyline
              className={styles.localTrail}
              points={trail.map((p) => p.join(',')).join(' ')}
            />
          )}
          {tether && <path className={styles.localTether} d={tether} />}
          {commanded && !lost && <path className={styles.localCommanded} d={commanded} />}
        </svg>
      ) : (
        <div className={styles.localEmpty}>
          <StatePanel
            type="empty"
            icon={view === 'map' ? 'map' : 'scan'}
            title={view === 'map' ? 'No global position' : 'No sonar connected'}
            body={
              view === 'map'
                ? 'The map returns when the vehicle reports a GNSS fix.'
                : 'Connect an imaging sonar in Configure → Payloads.'
            }
          />
        </div>
      )}
      {view === 'local' && (
        <>
          <span className={styles.origin} style={{ left: ox - 10, top: oy - 10 }}>
            <Icon name="crosshair" size="lg" />
          </span>
          <span
            className={cx(styles.originLabel, 'ugcs-type-readout-xs')}
            style={{ left: ox + 14, top: oy + 10 }}
          >
            Dive start · 0,0
          </span>
          {v && (
            <div className={styles.localVehicle} style={{ left: v[0] - 20, top: v[1] - 20 }}>
              <VehicleMarker
                heading={t.heading}
                state={lost ? 'lost' : 'active'}
                label={
                  lost ? `${vehicle.name} · lost ${Math.round(t.link.lostForS)} s` : vehicle.name
                }
              />
            </div>
          )}
          <span className={cx(styles.localScale, 'ugcs-type-readout-xs')}>
            {Math.round(80 / ppm)} m
          </span>
        </>
      )}
      <div className={cx(styles.overlay, styles.viewHeader)}>
        <SegmentedControl
          aria-label="Position view"
          value={view}
          onChange={setView}
          options={[
            { value: 'local', label: 'Local' },
            { value: 'map', label: 'Map' },
            { value: 'sonar', label: 'Sonar' },
          ]}
        />
        <span className={cx(styles.muted, 'ugcs-type-label-default')}>
          Local frame · N ↑ · {ppm >= 20 ? 1 : 5} m grid
        </span>
      </div>
      <div className={cx(styles.overlay, styles.controls)}>
        <MapControlGroup
          onZoomIn={() => setZoom((z) => Math.min(4, z * 1.25))}
          onZoomOut={() => setZoom((z) => Math.max(0.25, z / 1.25))}
          onCentre={() => setZoom(1)}
        />
      </div>
      <div className={cx(styles.overlay, styles.localMessage)}>
        <InlineMessage level="info">
          No global position. Showing position relative to dive start (DVL). Map view returns when
          GNSS is available.
        </InlineMessage>
      </div>
    </div>
  );
}
