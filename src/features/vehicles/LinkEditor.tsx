import { useEffect, useState } from 'react';
import {
  Button,
  CommandStatus,
  Dialog,
  Dropdown,
  NumericField,
  SegmentedControl,
  TextField,
  Toggle,
} from '@/ui/primitives';
import { cx } from '@/ui/cx';
import { registryBackend } from '@/services/registry';
import type { LinkConfig, LinkInfo, LinkTestResult } from '@/services/types';
import { useVehiclesStore } from '@/state/vehicles';
import { linkConfigError, linkConfigOf, withKind } from './model';
import styles from './Vehicles.module.css';

const BAUDS = ['57600', '115200', '230400', '460800', '921600'] as const;

/**
 * Link editor (VEH-03, Figma 53:1065): transport, name, address and port,
 * protocol, auto-connect and forwarding, with a heartbeat test.
 */
export function LinkEditor({ link, onClose }: { link: LinkInfo | null; onClose: () => void }) {
  const links = useVehiclesStore((s) => s.links);
  const [c, setC] = useState<LinkConfig>(() => linkConfigOf(link, links));
  const [test, setTest] = useState<LinkTestResult | 'testing' | null>(null);
  const [touched, setTouched] = useState(false);
  const error = linkConfigError(c);
  // Serial: offer the ports this computer has (COM3, /dev/ttyACM0…).
  const [ports, setPorts] = useState<string[]>([]);
  const serial = c.kind === 'serial';
  useEffect(() => {
    if (!serial) return;
    void registryBackend()
      .serialPorts()
      .then((p) => {
        setPorts(p);
        const first = p[0];
        if (first)
          setC((x) =>
            x.kind === 'serial' && !p.includes(x.address) && !link ? { ...x, address: first } : x,
          );
      })
      .catch(() => undefined);
  }, [serial, link]);
  const set = (patch: Partial<LinkConfig>) => {
    setC((x) => ({ ...x, ...patch }));
    setTest(null);
  };

  return (
    <Dialog
      open
      title={link ? `Edit ${link.name}` : 'New link'}
      width={560}
      onClose={onClose}
      confirmLabel={link ? 'Save' : 'Save and connect'}
      confirmDisabled={touched && !!error}
      onConfirm={() => {
        setTouched(true);
        if (error) return;
        void registryBackend()
          .saveLink(c)
          .then((next) => {
            useVehiclesStore.getState().setLinks(next);
            onClose();
          });
      }}
    >
      <div className={styles.form}>
        <SegmentedControl
          aria-label="Transport"
          fill
          value={c.kind}
          onChange={(kind) => {
            setC((x) => withKind(x, kind));
            setTest(null);
          }}
          options={[
            { value: 'serial', label: 'Serial' },
            { value: 'udp', label: 'UDP' },
            { value: 'tcp', label: 'TCP' },
          ]}
        />
        <TextField
          label="Name"
          value={c.name}
          onChange={(e) => set({ name: e.target.value })}
          error={touched && !c.name.trim() ? 'Give the link a name' : undefined}
        />
        <div className={styles.formRow}>
          <TextField
            label={c.kind === 'udp' ? 'Listen address' : c.kind === 'tcp' ? 'Host' : 'Device'}
            size="sm"
            value={c.address}
            onChange={(e) => set({ address: e.target.value })}
            {...(serial ? { list: 'ugcs-serial-ports' } : {})}
          />
          {serial && (
            <datalist id="ugcs-serial-ports">
              {ports.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          )}
          {c.kind === 'serial' ? (
            <Dropdown
              label="Baud"
              value={String(c.baud ?? 57600) as (typeof BAUDS)[number]}
              options={BAUDS.map((b) => ({ value: b, label: b }))}
              onChange={(b) => set({ baud: Number(b) })}
            />
          ) : (
            <NumericField
              label="Port"
              value={c.port ?? 0}
              min={1}
              max={65535}
              step={1}
              precision={0}
              onChange={(port) => set({ port })}
              {...(touched && error?.startsWith('Port') ? { error } : {})}
            />
          )}
        </div>
        <Dropdown
          label="Protocol"
          value={c.protocol}
          options={[
            { value: 'mavlink2', label: 'MAVLink 2 (fallback to 1)' },
            { value: 'mavlink2-only', label: 'MAVLink 2 only' },
            { value: 'mavlink1', label: 'MAVLink 1' },
          ]}
          onChange={(protocol) => set({ protocol })}
        />
        <div className={styles.formToggles}>
          <Toggle
            label="Connect automatically on start"
            on={c.autoConnect}
            onChange={(autoConnect) => set({ autoConnect })}
          />
          <Toggle
            label="Forward to other GCS (UDP 14560)"
            on={c.forward}
            onChange={(forward) => set({ forward })}
          />
        </div>
        <div className={styles.formTest}>
          <Button
            icon="activity"
            disabled={test === 'testing' || !!error}
            onClick={() => {
              setTest('testing');
              void registryBackend().testLink(c).then(setTest);
            }}
          >
            Test link
          </Button>
          {test === 'testing' && <CommandStatus state="sending">Listening…</CommandStatus>}
          {test && test !== 'testing' && (
            <>
              <CommandStatus state={test.ok ? 'accepted' : 'rejected'}>
                {test.ok ? 'Heartbeat received' : 'Test failed'}
              </CommandStatus>
              <span className={cx(styles.muted, 'ugcs-type-body-dense')}>{test.text}</span>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
