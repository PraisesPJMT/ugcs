import { Spine, SpineItem } from '@/ui/instruments';
import { Button, StatusBadge } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { MissionTransfer } from '@/services/types';
import type { PlanRow } from './model';
import styles from './Plan.module.css';

export interface PlanSpineProps {
  rows: PlanRow[];
  changes: number;
  selected: number | null;
  onSelect: (seq: number) => void;
  onAdd: () => void;
  onDownload: () => void;
  onUpload: () => void;
  /** Upload unavailable (no link); the reason is the button's title. */
  uploadBlocked?: string | undefined;
  /** While an upload runs the spine shows per-item transfer state (MIS-04). */
  transfer?: MissionTransfer | undefined;
  vehicle: string;
}

/**
 * Mission items (MIS-02 v2, Figma 78:3881): count, add, the item spine (home
 * first) with edited items' numbers in magenta, Download / Upload.
 */
export function PlanSpine({
  rows,
  changes,
  selected,
  onSelect,
  onAdd,
  onDownload,
  onUpload,
  uploadBlocked,
  transfer,
  vehicle,
}: PlanSpineProps) {
  const running = transfer?.state === 'running';
  const items = rows.length - 1;
  return (
    <aside className={styles.spinePanel} aria-label="Mission items">
      <header className={styles.spineHeader}>
        <div className={styles.spineTitle}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>
            {running ? `Transfer to ${vehicle}` : 'Mission items'}
          </span>
          <span className={styles.grow} />
          {changes > 0 && <StatusBadge level="caution">{`${changes} not uploaded`}</StatusBadge>}
        </div>
        <div className={styles.count}>
          <span className="ugcs-type-display-m">{running ? transfer.done : items}</span>
          <span className={cx(styles.muted, 'ugcs-type-readout-s')}>
            {running ? `/ ${transfer.total} uploaded` : 'items'}
          </span>
          <span className={styles.grow} />
          {!running && (
            <Button size="sm" icon="plus" onClick={onAdd}>
              Add item
            </Button>
          )}
        </div>
      </header>
      <div className={styles.spineScroll}>
        <Spine label={running ? 'Upload progress' : 'Mission items'}>
          {rows.map((r, k) => {
            // During upload rows go out in order (home first): the first `done`
            // are acknowledged, the next one is in flight.
            const sent = running && k < transfer.done;
            const sending = running && k === transfer.done;
            return (
              <SpineItem
                key={r.seq}
                state={sent ? 'done' : sending ? 'active' : 'next'}
                number={r.number}
                title={r.title}
                detail={
                  running
                    ? sent
                      ? r.changed
                        ? 'Uploaded · changed'
                        : 'Uploaded'
                      : sending
                        ? 'Uploading…'
                        : 'Queued'
                    : r.detail
                }
                detailTone={!running && r.warn ? 'warning' : undefined}
                changed={!running && r.changed}
                selected={!running && r.seq === selected}
                first={k === 0}
                last={k === rows.length - 1}
                onSelect={running ? undefined : () => onSelect(r.seq)}
              />
            );
          })}
        </Spine>
      </div>
      <footer className={styles.spineActions}>
        <Button icon="download" disabled={running} onClick={onDownload}>
          Download
        </Button>
        <Button
          variant="primary"
          icon="upload"
          disabled={running || !!uploadBlocked}
          title={uploadBlocked}
          onClick={onUpload}
        >
          Upload
        </Button>
      </footer>
    </aside>
  );
}
