import { VitalsTile } from '@/ui/instruments';
import { Button, IconButton, InlineMessage, StatusBadge, Toggle } from '@/ui/primitives';
import { Icon, type IconName } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { registryBackend } from '@/services/registry';
import type { LinkInfo } from '@/services/types';
import { useVehiclesStore } from '@/state/vehicles';
import { linkStats, linkTraffic } from './model';
import styles from './Vehicles.module.css';

const KIND_ICON: Record<LinkInfo['kind'], IconName> = {
  udp: 'wifi',
  serial: 'plug',
  tcp: 'activity',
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
export function LinksPage({ onEdit }: { onEdit: (link: LinkInfo | null) => void }) {
  const links = useVehiclesStore((s) => s.links);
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
        <Button variant="primary" icon="plus" onClick={() => onEdit(null)}>
          New link
        </Button>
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
            </span>
            <span className={styles.colActions} role="cell">
              <IconButton
                icon="settings"
                size="sm"
                label={`Edit ${l.name}`}
                onClick={() => onEdit(l)}
              />
              <IconButton icon="more" size="sm" label={`${l.name} options`} />
            </span>
          </div>
        ))}
      </div>

      <InlineMessage level="info">
        Links stay open when you switch vehicles. Closing a link with an armed vehicle needs
        confirmation.
      </InlineMessage>
    </div>
  );
}
