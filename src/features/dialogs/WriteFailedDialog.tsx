import { Button, Dialog } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { ParamWriteResult } from '@/services/types';
import { line, writeReport } from './report';
import styles from './Dialogs.module.css';

/**
 * Parameter write failed (DLG-06): which values the vehicle accepted and which
 * it rejected, with the reason. Rejected values stay pending.
 */
export function WriteFailedDialog({
  vehicleName,
  results,
  armed,
  onClose,
  onOpenLog,
  onRetryWhenDisarmed,
}: {
  vehicleName: string;
  results: ParamWriteResult[];
  armed: boolean;
  onClose: () => void;
  onOpenLog: () => void;
  onRetryWhenDisarmed: () => void;
}) {
  const failed = results.filter((r) => !r.ok);
  const ok = results.length - failed.length;
  return (
    <Dialog
      open
      title="Parameter write failed"
      icon="octagon-alert"
      code="DLG-06"
      tone="warning"
      width={520}
      closeButton={false}
      onClose={onClose}
      footer={
        <>
          <Button
            variant="ghost"
            icon="download"
            className={styles.accent}
            onClick={() => void navigator.clipboard?.writeText(writeReport(results))}
          >
            Copy details
          </Button>
          <Button onClick={onOpenLog}>Open event log</Button>
          {armed ? (
            <Button variant="primary" onClick={onRetryWhenDisarmed}>
              Retry when disarmed
            </Button>
          ) : (
            <Button variant="primary" onClick={onClose}>
              Close
            </Button>
          )}
        </>
      }
    >
      <p className={styles.flush}>
        {vehicleName} rejected {failed.length} of {results.length} parameters.
        {ok ? ` The other ${ok} ${ok === 1 ? 'was' : 'were'} written and verified.` : ''}
      </p>
      <pre className={cx(styles.report, 'ugcs-type-readout-xs')}>
        {results.map((r) =>
          r.ok ? (
            <span key={r.name}>{line(r)}</span>
          ) : (
            <span key={r.name} className={styles.rejected}>
              {line(r)}
              {`\n  reason: ${r.reason ?? 'unknown'}\n  code: ${r.code ?? '—'}`}
            </span>
          ),
        )}
      </pre>
    </Dialog>
  );
}
