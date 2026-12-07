import { useState } from 'react';
import { Dialog } from '@/ui/primitives';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import type { DiscoveredSystem } from '@/services/types';
import { WIZARD_CATEGORIES, suggestCategory, type WizardCategory } from './model';
import styles from './Vehicles.module.css';

const STEPS = ['Detected', 'Category', 'Profile', 'Capabilities'];
/** The wizard opens on the category step: detection already happened in Discovery. */
const CURRENT = 1;

/**
 * Identify vehicle (VEH-05, Figma 53:1345): confirm the category suggested by
 * the heartbeat. The profile and capability steps are not designed yet, so
 * the wizard stops at the category.
 */
export function IdentifyWizard({
  system,
  onClose,
}: {
  system: DiscoveredSystem;
  onClose: () => void;
}) {
  const suggested = suggestCategory(system.mavType);
  const [category, setCategory] = useState<WizardCategory>(suggested.category);

  return (
    <Dialog
      open
      title={`Identify new vehicle · SYS ${system.sysId}`}
      width={720}
      onClose={onClose}
      cancelLabel="Back"
      confirmLabel="Next · Profile"
      confirmDisabled
    >
      <div className={styles.form}>
        <ol className={styles.stepper} aria-label="Steps">
          {STEPS.map((s, k) => (
            <li
              key={s}
              className={cx(
                styles.step,
                k < CURRENT && styles.stepDone,
                k === CURRENT && styles.stepCurrent,
              )}
              aria-current={k === CURRENT ? 'step' : undefined}
            >
              {k > 0 && <span className={styles.stepLine} aria-hidden />}
              <span className={cx(styles.stepMark, 'ugcs-type-label-micro')}>
                {k < CURRENT ? <Icon name="check" size="sm" /> : k + 1}
              </span>
              <span className={k === CURRENT ? 'ugcs-type-label-default' : 'ugcs-type-body-dense'}>
                {s}
              </span>
            </li>
          ))}
        </ol>
        <h3 className={cx(styles.h2, 'ugcs-type-title-section')}>What kind of vehicle is this?</h3>
        <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-default')}>
          Suggested from the heartbeat (MAV_TYPE {system.mavType} · {suggested.name}). Confirm or
          choose another; this sets the Operate layout, terms and commands.
        </p>
        <div className={styles.categoryGrid} role="radiogroup" aria-label="Vehicle category">
          {WIZARD_CATEGORIES.map((c) => {
            const on = c.value === category;
            return (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={on}
                className={cx(styles.category, on && styles.categoryOn)}
                onClick={() => setCategory(c.value)}
              >
                <Icon name={`vehicle/${c.value}`} size="lg" />
                <span className={on ? 'ugcs-type-label-default' : 'ugcs-type-body-dense'}>
                  {c.label}
                </span>
                {c.value === suggested.category && (
                  <span className={cx(styles.muted, 'ugcs-type-label-micro')}>Suggested</span>
                )}
              </button>
            );
          })}
        </div>
        <p className={cx(styles.subtle, styles.flush, 'ugcs-type-body-dense')}>
          The profile and capability steps are not available yet.
        </p>
      </div>
    </Dialog>
  );
}
