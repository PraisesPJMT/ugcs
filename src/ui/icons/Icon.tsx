import type { SVGProps } from 'react';
import { UI_ICONS, VEHICLE_ICONS } from './paths';

export type UiIconName = keyof typeof UI_ICONS;
export type VehicleIconName = keyof typeof VEHICLE_ICONS;
export type IconName = UiIconName | `vehicle/${VehicleIconName}`;
export type IconSize = 'sm' | 'md' | 'lg' | 'xl';

const PX: Record<IconSize, number> = { sm: 12, md: 16, lg: 20, xl: 24 };

function pathsFor(name: IconName): readonly string[] {
  return name.startsWith('vehicle/')
    ? VEHICLE_ICONS[name.slice(8) as VehicleIconName]
    : UI_ICONS[name as UiIconName];
}

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: IconSize;
  /** Accessible name. Omit for decorative icons (the default). */
  label?: string;
}

/** Figma icon (16 px grid, 1.5 px stroke) drawn in currentColor. */
export function Icon({ name, size = 'md', label, ...rest }: IconProps) {
  const px = PX[size];
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      {...rest}
    >
      {pathsFor(name).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
