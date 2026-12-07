import { useEffect, useRef, useState } from 'react';
import { Spine, SpineItem } from '@/ui/instruments';
import { Button, Checkbox, IconButton, InlineMessage, StatusBadge } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { PluginInfo } from '@/services/types';
import styles from './Plugins.module.css';

/**
 * Plugin update (PLG-02, Figma 108:1204): the package is verified and checked
 * for compatibility, then the operator reviews what the new version asks for.
 * Unticked permissions are not granted. Install runs steps 4–5 and keeps the
 * plugin's vehicles.
 */
export function UpdateDialog({
  plugin,
  onClose,
  onInstall,
}: {
  plugin: PluginInfo;
  onClose: () => void;
  onInstall: (grant: string[]) => Promise<void>;
}) {
  const update = plugin.update;
  const [grant, setGrant] = useState(() => new Set(update?.permissions.map((p) => p.id) ?? []));
  const [installing, setInstalling] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  if (!update) return null;
  const added = update.permissions.filter((p) => p.isNew);
  const commands = update.permissions.some((p) => p.risk === 'high' && grant.has(p.id));
  const step = installing ? 3 : 2;
  const steps = [
    { title: 'Verify package', detail: update.verified },
    { title: 'Compatibility', detail: update.compatibility },
    {
      title: 'Review permissions',
      detail: added.length ? `${added.length} new since ${plugin.version}` : 'unchanged',
    },
    { title: 'Install', detail: installing ? 'installing…' : 'sandboxed' },
    {
      title: 'Enable',
      detail: plugin.vehicles.length ? plugin.vehicles.join(', ') : 'choose vehicles',
    },
  ];

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label={`Install plugin ${plugin.name} ${update.version}`}
      onCancel={(e) => {
        e.preventDefault();
        if (!installing) onClose();
      }}
    >
      <header className={styles.dialogHead}>
        <div className={styles.detailTitle}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Install plugin</span>
          <span className={styles.grow} />
          {added.length > 0 && (
            <StatusBadge level="caution">{`New permission${added.length > 1 ? 's' : ''}`}</StatusBadge>
          )}
          <IconButton icon="x" size="sm" label="Close" disabled={installing} onClick={onClose} />
        </div>
        <h2 className={cx(styles.flush, 'ugcs-type-title-section')}>
          {plugin.name} {update.version} · {plugin.publisher}
        </h2>
      </header>
      <div className={styles.dialogBody}>
        <div className={styles.dialogSteps}>
          <Spine label="Install steps">
            {steps.map((s, k) => (
              <SpineItem
                key={s.title}
                number={String(k + 1)}
                title={s.title}
                detail={s.detail}
                state={k < step ? 'done' : k === step ? 'active' : 'next'}
                first={k === 0}
                last={k === steps.length - 1}
              />
            ))}
          </Spine>
        </div>
        <div className={styles.dialogMain}>
          <h3 className={cx(styles.flush, 'ugcs-type-body-emphasis')}>This update asks for:</h3>
          <ul className={styles.asks}>
            {update.permissions.map((p) => (
              <li key={p.id} className={cx(styles.ask, p.isNew && styles.askNew)}>
                <Checkbox
                  label={
                    <span className={styles.askText}>
                      <span className={styles.askTitle}>
                        <span className="ugcs-type-body-emphasis">{p.label}</span>
                        {p.isNew && (
                          <span className={cx(styles.isNew, 'ugcs-type-readout-xs')}>new</span>
                        )}
                      </span>
                      <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
                        {p.description}
                      </span>
                    </span>
                  }
                  checked={grant.has(p.id)}
                  disabled={installing}
                  onChange={(on) =>
                    setGrant((g) => {
                      const next = new Set(g);
                      if (on) next.add(p.id);
                      else next.delete(p.id);
                      return next;
                    })
                  }
                />
                <StatusBadge level={p.risk === 'high' ? 'caution' : 'info'}>
                  {p.risk === 'high' ? 'Commands' : 'Low'}
                </StatusBadge>
              </li>
            ))}
          </ul>
          {commands && (
            <InlineMessage level="caution">
              Plugin commands still need hold-to-confirm in flight; a plugin can never bypass it.
            </InlineMessage>
          )}
        </div>
      </div>
      <footer className={styles.dialogFoot}>
        <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
          You can revoke any permission later in plugin detail.
        </span>
        <span className={styles.grow} />
        <Button
          variant="ghost"
          className={styles.accentGhost}
          disabled={installing}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          icon="download"
          disabled={installing}
          onClick={() => {
            setInstalling(true);
            void onInstall([...grant]);
          }}
        >
          {installing ? 'Installing…' : 'Install update'}
        </Button>
      </footer>
    </dialog>
  );
}
