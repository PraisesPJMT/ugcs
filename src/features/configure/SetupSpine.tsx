import { Spine, SpineItem } from '@/ui/instruments';
import { Button, StatusBadge } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { ConfigSection } from '@/services/types';
import { currentStep, setupProgress, type SetupStep } from './model';
import styles from './Configure.module.css';

/**
 * Setup spine (CFG-01 v2, Figma 105:1838): the nine setup steps with the one
 * to work on next expanded; Continue setup opens its section.
 */
export function SetupSpine({
  title,
  steps,
  onOpen,
}: {
  title: string;
  steps: SetupStep[];
  onOpen: (section: ConfigSection) => void;
}) {
  const { complete, total, toDo } = setupProgress(steps);
  const current = currentStep(steps);
  const next = steps.find((s) => s.state === 'attention' || s.state === 'todo');
  return (
    <aside className={styles.setup} aria-label="Setup">
      <header className={styles.setupHead}>
        <div className={styles.setupTitle}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Setup</span>
          <span className={styles.grow} />
          {toDo > 0 ? (
            <StatusBadge level="caution">{`${toDo} to do`}</StatusBadge>
          ) : (
            <StatusBadge level="nominal">Complete</StatusBadge>
          )}
        </div>
        <h2 className={cx(styles.flush, 'ugcs-type-title-section')}>{title}</h2>
        <div className={styles.setupCount}>
          <span className="ugcs-type-display-m">{complete}</span>
          <span className={cx(styles.muted, 'ugcs-type-readout-s')}>/ {total} steps complete</span>
        </div>
      </header>
      <div className={styles.setupSpine}>
        <Spine label="Setup steps">
          {steps.map((s, k) => (
            <SpineItem
              key={s.number}
              number={s.number}
              title={s.title}
              detail={s.detail}
              state={s.state === 'done' ? 'done' : s === current ? 'active' : 'next'}
              facts={s === current ? s.facts : undefined}
              tone={s.state === 'attention' ? 'warning' : undefined}
              first={k === 0}
              last={k === steps.length - 1}
              onSelect={() => onOpen(s.section)}
            />
          ))}
        </Spine>
      </div>
      <footer className={styles.setupActions}>
        <Button
          variant="primary"
          icon="chevron-right"
          disabled={!next}
          onClick={() => next && onOpen(next.section)}
        >
          Continue setup
        </Button>
      </footer>
    </aside>
  );
}
