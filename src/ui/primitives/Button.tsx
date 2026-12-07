import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../icons';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ControlSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ControlSize;
  /** Leading icon (Figma "Show icon" + "Icon"). */
  icon?: IconName;
  children: ReactNode;
}

/**
 * Figma: Button 3:104. Primary = accent, one per view; Secondary = default;
 * Ghost = low emphasis / toolbar text actions; Destructive = significant risk
 * (opens an inline confirm). Height follows density.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        styles.button,
        styles[variant],
        styles[size],
        size === 'lg' ? 'ugcs-type-body-emphasis' : 'ugcs-type-label-default',
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
