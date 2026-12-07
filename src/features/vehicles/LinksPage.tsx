import { VitalsTile } from '@/ui/instruments';
import { useState } from 'react';
import {
  Button,
  Dialog,
  IconButton,
  InlineMessage,
  MoreMenu,
  StatusBadge,
  Toggle,
} from '@/ui/primitives';
import { Icon, type IconName } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { registryBackend } from '@/services/registry';
import { startSimulatorLink, stopSimulatorLink } from '@/services/vehicles';
import { isTauri } from '@/services/window';
import type { LinkInfo } from '@/services/types';
import { useTelemetryStore } from '@/state/telemetry';
import { useVehiclesStore } from '@/state/vehicles';
import { linkStats, linkTraffic } from './model';
import styles from './Vehicles.module.css';

const KIND_ICON: Record<LinkInfo['kind'], IconName> = {
  udp: 'wifi',
  serial: 'plug',
  tcp: 'activity',
  sim: 'play',
};

function LinkStatus({ l }: { l: LinkInfo }) {
  if (l.status === 'connected') return <StatusBadge level="nominal">Connected</StatusBadge>;
  if (l.status === 'standby') return <StatusBadge level="unknown">Standby</StatusBadge>;
  return <StatusBadge level="warning">No data</StatusBadge>;
}

/**
 * Link manager (VEH-02, Figma 52:404): the connections UGCS listens on, with
 * traffic, status and auto-connect. New link and the gear open the link
 * editor (VEH-03).
 */
const apply = (p: Promise<LinkInfo[]>) =>
  void p.then((next) => useVehiclesStore.getState().setLinks(next));

/** Armed vehicles last heard on a link. */
function armedOn(linkId: string): string[] {
  const { records } = useVehiclesStore.getState();
  const fleet = useTelemetryStore.getState().byVehicle;
  return records.filter((r) => r.linkId === linkId && fleet[r.vehicleId]?.armed).map((r) => r.name);
}

export function LinksPage({ onEdit }: { onEdit: (link: LinkInfo | null) => void }) {
  const links = useVehiclesStore((s) => s.links);
  const [closing, setClosing] = useState<{
    link: LinkInfo;
    action: 'disconnect' | 'delete';
    armed: string[];
  } | null>(null);
  const discovery = useVehiclesStore((s) => s.discovery);
  const components = discovery.reduce((n, s) => n + s.components.length, 0);
  const st = linkStats(links, discovery.length, components);

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={styles.pageText}>
          <h2 className={cx(styles.h2, 'ugcs-type-title-panel')}>Links</h2>
          <p className={cx(styles.muted, 'ugcs-type-body-default')}>
            Connections UGCS listens on. Vehicles found on any link appear in Discovery.
          </p>
        </div>
        <div className={styles.headActions}>
          {/* Desktop only: the web build's scenario vehicles are already simulated. */}
          {isTauri() && !links.some((l) => l.kind === 'sim') && (
            <Button variant="secondary" icon="play" onClick={() => void startSimulatorLink()}>
              Start simulator
            </Button>
          )}
          <Button variant="primary" icon="plus" onClick={() => onEdit(null)}>
            New link
          </Button>
        </div>
      </header>

      <div className={cx(styles.stats, styles.statsNarrow)}>
        <VitalsTile
          icon="plug"
          label="Links"
          meta={`${st.autoConnect} auto-connect`}
          value={String(st.links)}
        />
        <VitalsTile
          icon="circle-check"
          label="Connected"
          meta={[st.standby && `${st.standby} standby`, st.noData && `${st.noData} no data`]
            .filter(Boolean)
            .join(' · ')}
          value={String(st.connected)}
        />
        <VitalsTile
          icon="activity"
          label="Traffic"
          meta={`UDP ${st.udp} · TCP ${st.tcp}`}
          value={String(st.traffic)}
          unit="msg/s"
        />
        <VitalsTile
          icon="satellite"
          label="Discovered"
          meta={`${st.components} components`}
          value={String(st.systems)}
          unit="systems"
        />
      </div>

      <div className={styles.linkList} role="table" aria-label="Links">
        <div className={cx(styles.linkHeader, 'ugcs-type-label-default')} role="row">
          <span className={styles.grow} role="columnheader">
            Link
          </span>
          <span className={styles.colAddress} role="columnheader">
            Address
          </span>
          <span className={styles.colTraffic} role="columnheader">
            Traffic
          </span>
          <span className={styles.colStatus} role="columnheader">
            Status
          </span>
          <span className={styles.colAuto} role="columnheader">
            Auto-connect
          </span>
          <span className={styles.colActions} role="columnheader" aria-label="Actions" />
        </div>
        {links.map((l) => (
          <div key={l.id} className={styles.linkRow} role="row" aria-label={l.name}>
            <span className={cx(styles.grow, styles.linkName)} role="cell">
              <Icon name={KIND_ICON[l.kind]} />
              <span className={styles.nameText}>
                <span className="ugcs-type-body-emphasis">{l.name}</span>
                <span className={cx(styles.muted, 'ugcs-type-body-dense')}>{l.detail}</span>
              </span>
            </span>
            <span
              className={cx(styles.colAddress, styles.muted, 'ugcs-type-readout-xs')}
              role="cell"
            >
              {l.address}
            </span>
            <span
              className={cx(styles.colTraffic, styles.muted, 'ugcs-type-readout-xs')}
              role="cell"
            >
              {linkTraffic(l)}
            </span>
            <span className={styles.colStatus} role="cell">
              <LinkStatus l={l} />
            </span>
            <span className={styles.colAuto} role="cell">
              {l.kind !== 'sim' && (
                <Toggle
                  label={l.autoConnect ? 'On' : 'Off'}
                  aria-label={`Auto-connect ${l.name}`}
                  on={l.autoConnect}
                  onChange={(on) =>
                    void registryBackend()
                      .setAutoConnect(l.id, on)
                      .then((next) => useVehiclesStore.getState().setLinks(next))
                  }
                />
              )}
            </span>
            <span className={styles.colActions} role="cell">
              {l.kind === 'sim' ? (
                <Button size="sm" icon="stop" onClick={() => void stopSimulatorLink()}>
                  Stop
                </Button>
              ) : (
                <>
                  <IconButton
                    icon="settings"
                    size="sm"
                    label={`Edit ${l.name}`}
                    onClick={() => onEdit(l)}
                  />
                  <MoreMenu
                    label={`${l.name} options`}
                    items={[
                      { value: 'edit', label: 'Edit…' },
                      l.status === 'standby'
                        ? { value: 'connect', label: 'Connect now' }
                        : { value: 'disconnect', label: 'Disconnect' },
                      { value: 'delete', label: 'Delete link…', divider: true },
                    ]}
                    onSelect={(a) => {
                      if (a === 'edit') return onEdit(l);
                      if (a === 'connect')
                        return apply(registryBackend().setLinkConnected(l.id, true));
                      // Closing a link that carries an armed vehicle asks first.
                      const armed = armedOn(l.id);
                      if (a === 'disconnect' && !armed.length)
                        return apply(registryBackend().setLinkConnected(l.id, false));
                      setClosing({
                        link: l,
                        action: a === 'delete' ? 'delete' : 'disconnect',
                        armed,
                      });
                    }}
                  />
                </>
              )}
            </span>
          </div>
        ))}
      </div>

      <InlineMessage level="info">
        Links stay open when you switch vehicles. Closing a link with an armed vehicle needs
        confirmation.
      </InlineMessage>
      {closing && (
        <Dialog
          open
          title={`${closing.action === 'delete' ? 'Delete' : 'Disconnect'} ${closing.link.name}?`}
          icon={closing.armed.length ? 'triangle-alert' : 'plug'}
          tone={closing.armed.length ? 'warning' : undefined}
          width={480}
          onClose={() => setClosing(null)}
          confirmLabel={closing.action === 'delete' ? 'Delete link' : 'Disconnect'}
          onConfirm={() => {
            const { link, action } = closing;
            setClosing(null);
            apply(
              action === 'delete'
                ? registryBackend().removeLink(link.id)
                : registryBackend().setLinkConnected(link.id, false),
            );
          }}
        >
          {closing.armed.length
            ? `${closing.armed.join(', ')} ${closing.armed.length > 1 ? 'are' : 'is'} armed and reporting on this link. UGCS stops receiving its telemetry; the vehicle follows its GCS-loss failsafe.`
            : closing.action === 'delete'
              ? 'The link is removed from this computer. Vehicles on it stop reporting until another link hears them.'
              : 'UGCS stops listening on this link until you connect it again.'}
        </Dialog>
      )}
    </div>
  );
}
