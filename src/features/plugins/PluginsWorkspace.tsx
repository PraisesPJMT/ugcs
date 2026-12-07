import { useEffect, useState } from 'react';
import { VitalsTile } from '@/ui/instruments';
import {
  Button,
  CapabilityState,
  InlineConfirm,
  InlineMessage,
  KeyValueList,
  StatusBadge,
  Table,
  Toggle,
  Tooltip,
  type Column,
} from '@/ui/primitives';
import { Icon, type IconName } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { pluginsBackend } from '@/services/plugins';
import type { PluginInfo } from '@/services/types';
import { pluginStats, uptime } from './model';
import { UpdateDialog } from './UpdateDialog';
import styles from './Plugins.module.css';

const NOT_YET = 'Installing from a file or the catalogue is not available yet';

function PluginState({ p }: { p: PluginInfo }) {
  if (p.state === 'update') return <StatusBadge level="caution">Update</StatusBadge>;
  if (p.state === 'unsigned') return <StatusBadge level="advisory">Unsigned</StatusBadge>;
  return <CapabilityState state={p.state} />;
}

/**
 * Plugins (PLG-01 + PLG-03, Figma 108:405): installed plugins with what they
 * add, versions, permissions and state, and the selected plugin's sandbox
 * usage and granted permissions. Updates open the permission review (PLG-02).
 */
export function PluginsWorkspace() {
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [picked, setPicked] = useState<string | undefined>();
  const [updating, setUpdating] = useState<PluginInfo | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    void pluginsBackend().list().then(setPlugins);
  }, []);

  const st = pluginStats(plugins);
  const selected = plugins.find((p) => p.id === picked) ?? plugins[0];

  const columns: Column<PluginInfo>[] = [
    {
      key: 'plugin',
      header: 'PLUGIN',
      render: (p) => (
        <span className={styles.nameCell}>
          <Icon name={p.icon as IconName} />
          <span className={styles.nameText}>
            <span className="ugcs-type-body-emphasis">{p.name}</span>
            <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>
              {p.publisher} · {p.signed ? 'signed' : 'unsigned'}
            </span>
          </span>
        </span>
      ),
    },
    { key: 'adds', header: 'ADDS', width: 182, render: (p) => p.adds },
    {
      key: 'version',
      header: 'VERSION',
      width: 142,
      type: 'ugcs-type-readout-s',
      render: (p) =>
        p.update ? (
          <button
            type="button"
            className={styles.updateLink}
            aria-label={`Update ${p.name} to ${p.update.version}`}
            onClick={(e) => {
              e.stopPropagation();
              setUpdating(p);
            }}
          >
            {p.version} → {p.update.version}
          </button>
        ) : (
          p.version
        ),
    },
    {
      key: 'perms',
      header: 'PERMISSIONS',
      width: 202,
      type: 'ugcs-type-readout-xs',
      render: (p) => p.permissionSummary,
    },
    { key: 'state', header: 'STATE', width: 122, render: (p) => <PluginState p={p} /> },
    {
      key: 'on',
      header: 'ON',
      width: 70,
      render: (p) => (
        <span onClick={(e) => e.stopPropagation()} role="presentation">
          <Toggle
            label=""
            aria-label={`${p.name} enabled`}
            on={p.enabled}
            onChange={(on) => void pluginsBackend().setEnabled(p.id, on).then(setPlugins)}
          />
        </span>
      ),
    },
  ];

  return (
    <div className={styles.workspace}>
      <div className={styles.page}>
        <header className={styles.pageHead}>
          <div className={styles.pageText}>
            <h2 className={cx(styles.flush, 'ugcs-type-title-panel')}>Plugins</h2>
            <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>
              Plugins add panels, payload drivers, map layers and vehicle categories. Each runs
              sandboxed with only the permissions you grant.
            </p>
          </div>
          <Tooltip label={NOT_YET}>
            <Button icon="upload" disabled>
              Install from file…
            </Button>
          </Tooltip>
          <Tooltip label={NOT_YET}>
            <Button variant="primary" icon="search" disabled>
              Browse catalogue
            </Button>
          </Tooltip>
        </header>

        <div className={styles.stats}>
          <VitalsTile
            icon="puzzle"
            label="Installed"
            meta={`${st.enabled} enabled`}
            value={String(st.installed)}
          />
          <VitalsTile
            icon="refresh"
            label="Updates"
            meta={
              st.newPermissions
                ? `${st.newPermissions} new permission${st.newPermissions > 1 ? 's' : ''}`
                : 'none'
            }
            value={String(st.updates)}
            level={st.updates ? 'caution' : undefined}
          />
          <VitalsTile
            icon="lock"
            label="Permissions"
            meta="granted"
            value={String(st.permissions)}
          />
          <VitalsTile
            icon="triangle-alert"
            label="Faults"
            meta={st.faultNames || 'none'}
            value={String(st.faults)}
            level={st.faults ? 'warning' : undefined}
          />
        </div>

        <div className={styles.table}>
          <Table
            aria-label="Plugins"
            columns={columns}
            rows={plugins}
            rowKey={(p) => p.id}
            selected={selected?.id}
            onSelect={(id) => {
              setPicked(id);
              setConfirm(false);
            }}
          />
        </div>
      </div>

      {selected && (
        <aside className={styles.detail} aria-label="Plugin details">
          <header className={styles.detailHead}>
            <div className={styles.detailTitle}>
              <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Plugin</span>
              <span className={styles.grow} />
              <PluginState p={selected} />
            </div>
            <h2 className={cx(styles.flush, 'ugcs-type-title-section')}>{selected.name}</h2>
          </header>
          <div className={styles.detailVitals}>
            <VitalsTile
              icon="clock"
              label="Uptime"
              meta={selected.enabled ? 'since start' : 'disabled'}
              value={selected.enabled ? uptime(selected.uptimeS) : '—'}
              unit={selected.enabled ? 'h' : undefined}
            />
            <VitalsTile
              icon="activity"
              label="CPU"
              meta={`limit ${selected.cpuLimitPct} %`}
              value={String(selected.cpuPct)}
              unit="%"
              bar={selected.cpuPct / selected.cpuLimitPct}
              level={selected.cpuPct > selected.cpuLimitPct * 0.8 ? 'caution' : undefined}
            />
            <VitalsTile
              icon="download"
              label="Memory"
              meta={`limit ${selected.memoryLimitMb}`}
              value={String(selected.memoryMb)}
              unit="MB"
              bar={selected.memoryMb / selected.memoryLimitMb}
              level={selected.memoryMb > selected.memoryLimitMb * 0.7 ? 'caution' : undefined}
            />
          </div>
          <div className={styles.detailBody}>
            {selected.fault && <InlineMessage level="warning">{selected.fault}</InlineMessage>}
            <KeyValueList
              rows={[
                ['Publisher', selected.publisherName],
                ['Signature', selected.signature],
                ['Adds', selected.addsDetail],
                ['Vehicles', selected.vehicles.join(', ') || 'None'],
              ]}
            />
            <span className="ugcs-type-title-pane-header">Granted permissions</span>
            <ul className={styles.perms}>
              {selected.granted.map((g) => (
                <li key={g.id} className={styles.perm}>
                  <span className={cx(styles.grow, 'ugcs-type-body-default')}>{g.label}</span>
                  <StatusBadge level={g.risk === 'high' ? 'caution' : 'info'}>{g.kind}</StatusBadge>
                </li>
              ))}
            </ul>
          </div>
          <span className={styles.grow} />
          {confirm && (
            <div className={styles.confirm}>
              <InlineConfirm
                title={`Uninstall ${selected.name}?`}
                consequence="Its panels, layers and commands are removed. Settings are kept for a reinstall."
                confirmLabel="Uninstall"
                onConfirm={() => {
                  setConfirm(false);
                  setPicked(undefined);
                  void pluginsBackend().uninstall(selected.id).then(setPlugins);
                }}
                onCancel={() => setConfirm(false)}
              />
            </div>
          )}
          <footer className={styles.detailActions}>
            <Tooltip label="Plugin settings are not available yet">
              <Button icon="settings" disabled>
                Settings
              </Button>
            </Tooltip>
            <Button variant="destructive" onClick={() => setConfirm(true)}>
              Uninstall
            </Button>
          </footer>
        </aside>
      )}

      {updating && (
        <UpdateDialog
          plugin={updating}
          onClose={() => setUpdating(null)}
          onInstall={(grant) =>
            pluginsBackend()
              .installUpdate(updating.id, grant)
              .then((next) => {
                setPlugins(next);
                setUpdating(null);
              })
          }
        />
      )}
    </div>
  );
}
