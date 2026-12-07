import { useState } from 'react';
import { VitalsTile } from '@/ui/instruments';
import {
  Button,
  CapabilityState,
  MoreMenu,
  InlineMessage,
  KeyValueList,
  Table,
  Tooltip,
  type Column,
} from '@/ui/primitives';
import { Icon, type IconName } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { registryBackend } from '@/services/registry';
import { focusWindow } from '@/services/window';
import { navigate } from '@/app/router';
import type { DeviceInfo } from '@/services/types';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { DEVICE_TYPE, deviceStats, devicesFor } from './model';
import styles from './Vehicles.module.css';

/** Re-opens a device's stream; the store follows the device read back. */
function reconnect(id: string) {
  return registryBackend()
    .reconnectDevice(id)
    .then((d) => useVehiclesStore.getState().putDevice(d));
}

const NOT_YET = 'Direct devices are added from their source settings, which are not available yet';

/**
 * Device manager (VEH-07, Figma 104:4196): cameras, gimbals, payloads and
 * sensors on the selected vehicle plus direct devices, with the inspector for
 * the selected device.
 */
export function DevicesPage() {
  const all = useVehiclesStore((s) => s.devices);
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const devices = devicesFor(all, vehicle?.id);
  const st = deviceStats(devices);
  const [picked, setPicked] = useState<string | undefined>();
  // Default to the first device that needs attention, as in Figma.
  const selected =
    picked ?? (devices.find((d) => d.state === 'degraded') ?? devices[0])?.id ?? undefined;

  const columns: Column<DeviceInfo>[] = [
    {
      key: 'device',
      header: 'DEVICE',
      render: (d) => (
        <span className={styles.nameCell}>
          <Icon name={d.icon as IconName} />
          <span className={styles.nameText}>
            <span className="ugcs-type-body-emphasis">{d.name}</span>
            <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{d.model}</span>
          </span>
        </span>
      ),
    },
    { key: 'type', header: 'TYPE', width: 122, render: (d) => DEVICE_TYPE[d.type] },
    {
      key: 'source',
      header: 'SOURCE',
      width: 222,
      type: 'ugcs-type-readout-s',
      render: (d) => d.source,
    },
    {
      key: 'caps',
      header: 'CAPABILITIES',
      width: 262,
      type: 'ugcs-type-readout-xs',
      render: (d) => d.capabilities.join(' · '),
    },
    {
      key: 'state',
      header: 'STATE',
      width: 142,
      render: (d) => <CapabilityState state={d.state} />,
    },
    {
      key: 'more',
      header: '',
      width: 48,
      render: (d) => (
        <MoreMenu
          label={`${d.name} options`}
          items={[
            { value: 'details', label: 'Show details' },
            { value: 'reconnect', label: 'Reconnect', disabled: d.state === 'available' },
            ...(d.type === 'camera' && d.vehicleId
              ? [{ value: 'payload', label: 'Open in Payload window' }]
              : []),
          ]}
          onSelect={(a) => {
            if (a === 'details') setPicked(d.id);
            if (a === 'reconnect') reconnect(d.id);
            if (a === 'payload')
              void focusWindow('payload').then((ok) => ok || navigate('/payload'));
          }}
        />
      ),
    },
  ];

  const device = devices.find((d) => d.id === selected);

  return (
    <>
      <div className={styles.page}>
        <header className={styles.pageHead}>
          <div className={styles.pageText}>
            <h2 className={cx(styles.h2, 'ugcs-type-title-panel')}>Devices</h2>
            <p className={cx(styles.muted, 'ugcs-type-body-dense')}>
              Cameras, gimbals, payloads and sensors, independent of the vehicle. A device shows
              only the controls its capabilities allow.
            </p>
          </div>
          <Tooltip label={NOT_YET}>
            <Button size="sm" icon="plus" disabled>
              Add direct device
            </Button>
          </Tooltip>
        </header>

        <div className={styles.stats}>
          <VitalsTile
            icon="camera"
            label="Devices"
            meta={vehicle ? `on ${vehicle.name}` : undefined}
            value={String(st.total)}
          />
          <VitalsTile icon="circle-check" label="Available" value={String(st.available)} />
          <VitalsTile
            icon="triangle-alert"
            label="Degraded"
            meta={st.degradedMeta}
            value={String(st.degraded)}
            level={st.degraded > 0 ? 'caution' : undefined}
          />
          <VitalsTile
            icon="plug"
            label="Plugin devices"
            meta={st.pluginMeta}
            value={String(st.plugins)}
          />
        </div>

        <div className={styles.table}>
          <Table
            aria-label="Devices"
            columns={columns}
            rows={devices}
            rowKey={(d) => d.id}
            selected={selected}
            onSelect={setPicked}
          />
        </div>
      </div>
      {device && <DeviceInspector key={device.id} device={device} />}
    </>
  );
}

function DeviceInspector({ device }: { device: DeviceInfo }) {
  const [busy, setBusy] = useState(false);
  return (
    <aside className={styles.inspector} aria-label="Device details">
      <header className={styles.inspectorHead}>
        <div className={styles.inspectorTitle}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Device</span>
          <span className={styles.grow} />
          <CapabilityState state={device.state} />
        </div>
        <h2 className={cx(styles.h2, 'ugcs-type-title-section')}>
          {device.name} · {device.model}
        </h2>
      </header>
      <div className={styles.inspectorVitals}>
        {device.metrics.map((m) => (
          <VitalsTile
            key={m.id}
            icon={m.icon as IconName}
            label={m.label}
            meta={m.meta}
            value={m.value}
            unit={m.unit}
            bar={m.bar}
            level={m.level}
          />
        ))}
      </div>
      <div className={styles.inspectorDetails}>
        <KeyValueList rows={device.details} />
      </div>
      {device.advice && (
        <div className={styles.inspectorAdvice}>
          <InlineMessage level={device.state === 'lost' ? 'warning' : 'caution'}>
            {device.advice}
          </InlineMessage>
        </div>
      )}
      <span className={styles.grow} />
      <footer className={styles.inspectorActions}>
        <Button
          icon="refresh"
          disabled={busy || device.state === 'available'}
          onClick={() => {
            setBusy(true);
            void reconnect(device.id).finally(() => setBusy(false));
          }}
        >
          {busy ? 'Reconnecting…' : 'Reconnect'}
        </Button>
        <Tooltip label="Source settings are not available yet">
          <Button variant="ghost" icon="settings" disabled>
            Edit source
          </Button>
        </Tooltip>
      </footer>
    </aside>
  );
}
