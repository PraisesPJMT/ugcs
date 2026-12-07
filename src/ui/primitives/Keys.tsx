import { cx } from '../cx';
import styles from './DataDisplay.module.css';

/** Key caps for a shortcut: ["Ctrl", "Shift", "E", "hold"] (Figma GLB-14 key cap). */
export function Keys({ keys, label }: { keys: readonly string[]; label?: string }) {
  return (
    <span className={styles.keys} aria-label={label ?? keys.join(' ')}>
      {keys.map((k) => (
        <kbd key={k} className={cx(styles.keyCap, 'ugcs-type-readout-xs')}>
          {k}
        </kbd>
      ))}
    </span>
  );
}
