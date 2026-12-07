import type { CSSProperties } from 'react';

export type StatusLevel =
  'nominal' | 'info' | 'advisory' | 'caution' | 'warning' | 'critical' | 'unknown' | 'stale';

type Paint = {
  d: string;
  fill?: string;
  stroke?: string;
  w?: number;
  cap?: boolean;
  join?: boolean;
};

const t = (name: string) => `var(--ugcs-${name})`;

// Exported from Figma "Status glyph" 7:161 (16 × 16). Colours mapped back to the
// tokens bound in Figma. Shape + colour + text, never colour alone (UX brief 6.3).
const GLYPHS: Record<StatusLevel, Paint[]> = {
  nominal: [
    {
      d: 'M8 15C11.87 15 15 11.87 15 8C15 4.13 11.87 1 8 1C4.13 1 1 4.13 1 8C1 11.87 4.13 15 8 15Z',
      fill: t('status-nominal-fill'),
    },
    { d: 'M4.8 8.2L7 10.4L11.2 6', stroke: t('status-on-nominal'), w: 1.7, cap: true, join: true },
  ],
  info: [
    {
      d: 'M14.5 8C14.5 11.59 11.59 14.5 8 14.5C4.41 14.5 1.5 11.59 1.5 8C1.5 4.41 4.41 1.5 8 1.5C11.59 1.5 14.5 4.41 14.5 8Z',
      stroke: t('status-info-fg'),
      w: 1.4,
    },
    { d: 'M8 7.2V11.2', stroke: t('status-info-fg'), w: 1.6, cap: true },
    {
      d: 'M8 5.8C8.5 5.8 8.9 5.4 8.9 4.9C8.9 4.4 8.5 4 8 4C7.5 4 7.1 4.4 7.1 4.9C7.1 5.4 7.5 5.8 8 5.8Z',
      fill: t('status-info-fg'),
    },
  ],
  advisory: [
    {
      d: 'M14 8C14 11.31 11.31 14 8 14C4.69 14 2 11.31 2 8C2 4.69 4.69 2 8 2C11.31 2 14 4.69 14 8Z',
      stroke: t('status-advisory-fg'),
      w: 2,
    },
  ],
  caution: [
    { d: 'M8 1.8L14.5 13.6H1.5L8 1.8Z', stroke: t('status-caution-fg'), w: 1.6, join: true },
    { d: 'M8 6V9.6', stroke: t('status-caution-fg'), w: 1.5, cap: true },
    {
      d: 'M8 12.25C8.47 12.25 8.85 11.87 8.85 11.4C8.85 10.93 8.47 10.55 8 10.55C7.53 10.55 7.15 10.93 7.15 11.4C7.15 11.87 7.53 12.25 8 12.25Z',
      fill: t('status-caution-fg'),
    },
  ],
  warning: [
    {
      d: 'M8 1L15.2 14.2H0.8L8 1Z',
      fill: t('status-warning-fill'),
      stroke: t('status-warning-fill'),
      w: 0.8,
      join: true,
    },
    { d: 'M8 5.6V9.6', stroke: t('status-on-warning'), w: 1.7, cap: true },
    {
      d: 'M8 12.75C8.52 12.75 8.95 12.32 8.95 11.8C8.95 11.28 8.52 10.85 8 10.85C7.48 10.85 7.05 11.28 7.05 11.8C7.05 12.32 7.48 12.75 8 12.75Z',
      fill: t('status-on-warning'),
    },
  ],
  critical: [
    { d: 'M5 0.8H11L15.2 5V11L11 15.2H5L0.8 11V5L5 0.8Z', fill: t('status-critical-fill') },
    { d: 'M8 4.2V9', stroke: t('status-on-critical'), w: 1.8, cap: true },
    {
      d: 'M8 12.5C8.55 12.5 9 12.05 9 11.5C9 10.95 8.55 10.5 8 10.5C7.45 10.5 7 10.95 7 11.5C7 12.05 7.45 12.5 8 12.5Z',
      fill: t('status-on-critical'),
    },
  ],
  unknown: [
    {
      d: 'M14.17 6.71C14.25 7.13 14.3 7.56 14.3 8C14.3 8.44 14.25 8.87 14.17 9.29M13.27 4.55C12.8 3.82 12.18 3.2 11.45 2.73M9.29 1.83C8.87 1.75 8.44 1.7 8 1.7C7.56 1.7 7.13 1.75 6.71 1.83M4.55 2.73C3.82 3.2 3.2 3.82 2.73 4.55M1.83 6.71C1.75 7.13 1.7 7.56 1.7 8C1.7 8.44 1.75 8.87 1.83 9.29M2.73 11.45C3.2 12.18 3.82 12.8 4.55 13.27M6.71 14.17C7.13 14.25 7.56 14.3 8 14.3C8.44 14.3 8.87 14.25 9.29 14.17M11.45 13.27C12.18 12.8 12.8 12.18 13.27 11.45',
      stroke: t('status-unknown'),
      w: 1.4,
    },
  ],
  stale: [
    {
      d: 'M14.3 8C14.3 11.48 11.48 14.3 8 14.3C4.52 14.3 1.7 11.48 1.7 8C1.7 4.52 4.52 1.7 8 1.7C11.48 1.7 14.3 4.52 14.3 8Z',
      stroke: t('status-unknown'),
      w: 1.4,
    },
    { d: 'M8 4.6V8L10.4 9.5', stroke: t('status-unknown'), w: 1.4, cap: true },
  ],
};

export interface StatusGlyphProps {
  level: StatusLevel;
  size?: 12 | 14 | 16;
  /** Draw as a solid silhouette in currentColor (used on filled badges and bars). */
  silhouette?: boolean;
  /** Accessible name; omit when adjacent text already names the level. */
  label?: string;
  style?: CSSProperties;
  className?: string;
}

/** Figma: Status glyph 7:161. */
export function StatusGlyph({
  level,
  size = 16,
  silhouette,
  label,
  style,
  className,
}: StatusGlyphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={{ flexShrink: 0, ...style }}
    >
      {GLYPHS[level].map((p) => (
        <path
          key={p.d}
          d={p.d}
          fill={p.fill ? (silhouette ? 'currentColor' : p.fill) : 'none'}
          stroke={p.stroke ? (silhouette ? 'currentColor' : p.stroke) : undefined}
          strokeWidth={p.w}
          strokeLinecap={p.cap ? 'round' : undefined}
          strokeLinejoin={p.join ? 'round' : undefined}
        />
      ))}
    </svg>
  );
}
