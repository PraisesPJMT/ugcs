import { useMemo, useRef } from 'react';
import { useElementSize } from '@/ui/layout';
import { cx } from '@/ui/cx';
import { estimateRoute } from '@/services/estimate';
import { terrain } from '@/services/terrain';
import type { MissionDraft } from '@/services/types';
import { MIN_CLEARANCE_M, elevationProfile, minClearance } from './model';
import styles from './Plan.module.css';

const PLOT_H = 124;
const PAD_TOP = 8;

/**
 * Elevation profile (MIS-10 v2, Figma 78:3870): terrain under the route and
 * the planned altitude (AMSL) along the flown distance; a dashed marker at the
 * item with the least terrain clearance when it is below the minimum.
 */
export function ElevationProfile({ draft }: { draft: MissionDraft }) {
  const ref = useRef<HTMLDivElement>(null);
  const { w } = useElementSize(ref);
  const samples = useMemo(() => elevationProfile(draft), [draft]);
  const min = useMemo(() => minClearance(draft), [draft]);
  const est = useMemo(() => estimateRoute(draft.items, draft.home), [draft]);

  const total = samples[samples.length - 1]?.d ?? 1;
  const values = samples.flatMap((s) => [s.terrain, s.planned]);
  const lo = Math.min(...values) - 5;
  const hi = Math.max(...values) + 5;
  const x = (d: number) => (d / total) * w;
  const y = (v: number) => PAD_TOP + (1 - (v - lo) / (hi - lo)) * (PLOT_H - PAD_TOP);

  const terrainPath = samples.length
    ? `M0 ${PLOT_H} ${samples.map((s) => `L${x(s.d)} ${y(s.terrain)}`).join(' ')} L${w} ${PLOT_H} Z`
    : '';
  const plannedPath = samples.map((s, k) => `${k ? 'L' : 'M'}${x(s.d)} ${y(s.planned)}`).join(' ');
  const warnAt = min && min.clearanceM < MIN_CLEARANCE_M ? est.at.get(min.seq)?.distM : undefined;

  const meta = [
    'AMSL',
    `terrain ${terrain.source}`,
    min ? `min clearance ${Math.round(min.clearanceM)} m at item ${min.seq}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className={styles.profile} aria-label="Elevation profile">
      <header className={styles.profileHeader}>
        <span className="ugcs-type-title-pane-header">Elevation profile</span>
        <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{meta}</span>
      </header>
      <div ref={ref} className={styles.plot}>
        {w > 0 && (
          <svg width={w} height={PLOT_H} role="img" aria-label={`Elevation profile, ${meta}`}>
            <path d={terrainPath} className={styles.terrain} />
            <path d={plannedPath} className={styles.planned} />
            {warnAt !== undefined && (
              <line
                x1={x(warnAt)}
                x2={x(warnAt)}
                y1={PAD_TOP}
                y2={PLOT_H}
                className={styles.warnMarker}
              />
            )}
          </svg>
        )}
      </div>
    </section>
  );
}
