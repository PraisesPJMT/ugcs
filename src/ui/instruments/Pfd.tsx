import type { CSSProperties, ReactNode } from 'react';
import { cx } from '@/ui/cx';
import { AttitudeRing } from './AttitudeRing';
import { HeadingRing } from './HeadingRing';
import { RibbonGauge, type RibbonGaugeProps } from './RibbonGauge';
import { flightDataLayout } from './flightData';
import styles from './Pfd.module.css';

export type RibbonSpec = Omit<RibbonGaugeProps, 'stale' | 'className'>;

export interface PfdClusterProps {
  /** Left ribbon (speed); omitted when the vehicle reports no speed. */
  speed?: RibbonSpec | undefined;
  /** Right ribbon (altitude or depth). */
  vertical?: RibbonSpec | undefined;
  /** Attitude when available; otherwise the heading ring is shown. */
  attitude?: { roll: number; pitch: number } | undefined;
  heading: number;
  commandedHeading?: number | undefined;
  courseOverGround?: number | undefined;
  stale?: boolean | undefined;
  /** Overlay, e.g. the LINK LOST state plate. */
  overlay?: ReactNode;
  /** Uniform scale 0.8–1.6; rendered via --pfd-scale, no re-layout. */
  scale?: number | undefined;
}

/**
 * PFD instrument cluster (OPS-02 v2): speed ribbon · attitude/heading ring ·
 * altitude ribbon at a native 620 × 276, scaled uniformly from the bottom-left.
 */
export function PfdCluster({
  speed,
  vertical,
  attitude,
  heading,
  commandedHeading,
  courseOverGround,
  stale,
  overlay,
  scale = 1,
}: PfdClusterProps) {
  return (
    <div className={styles.scaled} style={{ '--pfd-scale': scale } as CSSProperties}>
      <div className={styles.cluster} role="group" aria-label="Primary flight display">
        {speed && <RibbonGauge {...speed} stale={stale} />}
        {attitude ? (
          <AttitudeRing
            roll={attitude.roll}
            pitch={attitude.pitch}
            heading={heading}
            commandedHeading={commandedHeading}
            stale={stale}
          />
        ) : (
          <HeadingRing
            heading={heading}
            commandedHeading={commandedHeading}
            courseOverGround={courseOverGround}
            stale={stale}
          />
        )}
        {vertical && <RibbonGauge {...vertical} stale={stale} />}
        {overlay}
      </div>
    </div>
  );
}

export interface FlightDataField {
  id: string;
  label: string;
  value: string;
  /** Critical while a failsafe concerns this value (e.g. HOME during RTL). */
  level?: 'critical' | undefined;
}

export interface FlightDataProps {
  /** "FLIGHT DATA", "DRIVE DATA", "DIVE DATA" by profile. */
  title?: string | undefined;
  /** Capability-driven list, most important first; extra fields appear as size allows. */
  fields: readonly FlightDataField[];
  width: number;
  height: number;
  stale?: boolean | undefined;
}

/** Flight data panel (OPS-02b): reflows to 1 column under 220 px, 2 above. */
export function FlightData({
  title = 'FLIGHT DATA',
  fields,
  width,
  height,
  stale,
}: FlightDataProps) {
  const { cols, visible } = flightDataLayout(width, height, fields.length);
  return (
    <section className={cx(styles.flightData, stale && styles.stale)} aria-label={title}>
      <h2 className={cx(styles.fdTitle, 'ugcs-type-label-micro')}>{title}</h2>
      <dl className={styles.fields} style={{ '--fd-cols': cols } as CSSProperties}>
        {fields.slice(0, visible).map((f) => (
          <div key={f.id} className={styles.field}>
            <dt className={cx(styles.fieldLabel, 'ugcs-type-label-micro')}>{f.label}</dt>
            <dd
              className={cx(
                styles.fieldValue,
                f.level === 'critical' && styles.fieldCritical,
                'ugcs-type-readout-m',
              )}
            >
              {f.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Critical state plate over frozen instruments ("LINK LOST"). */
export function StatePlate({ title, body }: { title: string; body: string }) {
  return (
    <div className={styles.plate} role="status">
      <span className={cx(styles.plateTitle, 'ugcs-type-title-section')}>{title}</span>
      <span className={cx(styles.plateBody, 'ugcs-type-body-dense')}>{body}</span>
    </div>
  );
}
