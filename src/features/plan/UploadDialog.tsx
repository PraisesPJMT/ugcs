import { Dialog, InlineMessage, KeyValueList, ProgressBar } from '@/ui/primitives';
import type { MissionDraft, MissionTransfer, Telemetry } from '@/services/types';
import { changedSeqs } from './model';
import styles from './Plan.module.css';

export interface UploadDialogProps {
  vehicle: string;
  draft: MissionDraft;
  telemetry: Telemetry | undefined;
  /** Item the vehicle is flying (Operate's current item). */
  currentSeq: number;
  transfer: MissionTransfer | undefined;
  onUpload: () => void;
  onCancelUpload: () => void;
  onClose: () => void;
}

/**
 * Upload mission (MIS-04 v2, Figma 78:4326): what the upload replaces, the
 * difference, a caution when the vehicle is flying in AUTO, then item-by-item
 * progress. Cancelling leaves the vehicle on its previous mission.
 */
export function UploadDialog({
  vehicle,
  draft,
  telemetry: t,
  currentSeq,
  transfer,
  onUpload,
  onCancelUpload,
  onClose,
}: UploadDialogProps) {
  const running = transfer?.state === 'running';
  const changed = changedSeqs(draft);
  const before = draft.uploaded.length;
  const after = draft.items.length;
  const delta = after - before;
  const flying = !!t?.armed && t.link.state !== 'lost';
  const auto = flying && t.modeShort === 'AUTO';
  const fence = draft.geofence ? `${draft.geofence.length} vertices` : 'none';
  return (
    <Dialog
      open
      title={`Upload mission to ${vehicle}`}
      width={520}
      onClose={running ? onCancelUpload : onClose}
      cancelLabel={running ? 'Cancel upload' : 'Cancel'}
      onCancel={running ? onCancelUpload : onClose}
      confirmLabel={running ? 'Uploading…' : 'Upload'}
      confirmDisabled={running}
      onConfirm={onUpload}
    >
      <div className={styles.dialogBody}>
        <p>
          Replaces the mission stored on the vehicle ({before} items).{' '}
          {flying
            ? `The vehicle is armed and flying item ${currentSeq} of the current mission.`
            : 'The vehicle is disarmed.'}
        </p>
        <KeyValueList
          rows={[
            ['Items', `${before} → ${after} (${delta >= 0 ? '+' : '−'}${Math.abs(delta)})`],
            ['Changed', changed.length ? `Items ${changed.join(', ')}` : 'None'],
            // Plan edits items only; fence and rally points travel unchanged.
            ['Geofence', `Unchanged · ${fence}`],
            ['Rally points', `${draft.rally.length} · unchanged`],
          ]}
        />
        {auto && (
          <InlineMessage level="caution">
            Vehicle is in AUTO. After upload it continues from item {currentSeq} of the new mission.
          </InlineMessage>
        )}
        {transfer?.state === 'cancelled' && transfer.message && (
          <InlineMessage level="info">{transfer.message}</InlineMessage>
        )}
        {running && (
          <ProgressBar
            label={`Uploading · item ${transfer.done} of ${transfer.total}`}
            value={transfer.total ? transfer.done / transfer.total : 0}
            width={486}
          />
        )}
      </div>
    </Dialog>
  );
}
