import type { ButtonHTMLAttributes } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../icons';
import type { ControlSize } from './Button';
import { Tooltip } from './Tooltip';
import styles from './IconButton.module.css';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconName;
  /** Accessible name; also shown as the tooltip. */
  label: string;
  /** Keyboard shortcut shown in the tooltip, e.g. "Ctrl Shift D". */
  shortcut?: string;
  variant?: 'ghost' | 'secondary';
  size?: ControlSize;
  /** Toggled on (Figma State=Selected). Renders aria-pressed. */
  selected?: boolean;
}

/** Figma: Icon button 3:145. Always paired with a tooltip. */
export function IconButton({
  icon,
  label,
  shortcut,
  variant = 'ghost',
  size = 'md',
  selected,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip label={label} shortcut={shortcut}>
      <button
        type={type}
        aria-label={label}
        aria-pressed={selected}
        className={cx(styles.iconButton, styles[variant], styles[size], className)}
        {...rest}
      >
        <Icon name={icon} size={size === 'lg' ? 'lg' : 'md'} />
      </button>
    </Tooltip>
  );
}
