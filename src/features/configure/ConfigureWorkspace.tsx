import { useEffect, useState } from 'react';
import { SectionList } from '@/ui/shell';
import { StatePanel } from '@/ui/primitives';
import { navigate } from '@/app/router';
import { configBackend } from '@/services/config';
import { diagnosticsBackend } from '@/services/diagnostics';
import { WriteFailedDialog } from '@/features/dialogs/WriteFailedDialog';
import type { ConfigSection, ParamWriteResult } from '@/services/types';
import { useConfigStore } from '@/state/config';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { CalibrationDialog } from './CalibrationDialog';
import { Overview } from './Overview';
import { ParametersPage } from './ParametersPage';
import { SafetyPage } from './SafetyPage';
import { SetupSpine } from './SetupSpine';
import { BUILT, SECTION_TITLE, configSection, setupSteps } from './model';
import { saveDraft, useConfig } from './useConfig';
import styles from './Configure.module.css';

const ORDER: ConfigSection[] = [
  'overview',
  'parameters',
  'calibration',
  'power',
  'safety',
  'modes',
  'inputs',
  'peripherals',
  'propulsion',
  'firmware',
];

/** Ticks once a second for "Last refresh 0:42 ago". */
function useNow() {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/**
 * Configure workspace (CFG-01/02/05/07): section list, the setup spine beside
 * the overview, and the parameter editor. Edits are drafts until written.
 */
export function ConfigureWorkspace({ sub, group }: { sub: string | undefined; group?: string }) {
  const section = configSection(sub);
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const id = vehicle?.id;
  const { loaded, params, draft = {}, setup } = useConfig(id);
  const armed = useTelemetryStore((s) => (id ? (s.byVehicle[id]?.armed ?? false) : false));
  const fence = useMissionStore((s) => (id ? s.byVehicle[id]?.geofence : undefined));
  const refreshedAt = useConfigStore((s) => (id ? (s.refreshedAt[id] ?? 0) : 0));
  const now = useNow();
  const [failed, setFailed] = useState<ParamWriteResult[] | null>(null);

  const open = (s: ConfigSection) => navigate(s === 'overview' ? '/configure' : `/configure/${s}`);
  const nav = (
    <SectionList
      title="Configure"
      value={section === 'calibration' ? 'overview' : section}
      onChange={open}
      sections={ORDER.map((s) => ({
        value: s,
        label: SECTION_TITLE[s],
        ...(BUILT.includes(s)
          ? {}
          : { disabled: true, reason: `${SECTION_TITLE[s]} settings are not available yet` }),
      }))}
    />
  );

  if (!vehicle || !loaded) return <div className={styles.workspace}>{nav}</div>;
  if (!params || !setup) {
    return (
      <div className={styles.workspace}>
        {nav}
        <div className={styles.empty}>
          <StatePanel
            type="unavailable"
            icon="sliders"
            title="Nothing to configure"
            body={`${vehicle.name} does not expose parameters to UGCS in this build.`}
          />
        </div>
      </div>
    );
  }

  const change = (name: string, value: number) => {
    useConfigStore.getState().setValue(vehicle.id, name, value);
    saveDraft(vehicle.id);
  };
  const refresh = () =>
    void configBackend()
      .getParams(vehicle.id)
      .then((p) => p && useConfigStore.getState().setParams(vehicle.id, p, performance.now()));
  const steps = setupSteps(params, draft, setup);

  if (section === 'parameters') {
    return (
      <div className={styles.workspace}>
        <ParametersPage
          vehicleName={vehicle.name}
          params={params}
          draft={draft}
          setup={setup}
          armed={armed}
          refreshedAt={refreshedAt}
          now={now}
          initialGroup={group ?? 'BATT_'}
          onChange={change}
          onRevert={(n) => {
            useConfigStore.getState().revert(vehicle.id, n);
            saveDraft(vehicle.id);
          }}
          onDiscard={() => {
            useConfigStore.getState().discard(vehicle.id);
            saveDraft(vehicle.id);
          }}
          onWrite={async () => {
            const { params: written, results } = await configBackend().writeParams(
              vehicle.id,
              draft,
            );
            useConfigStore.getState().setParams(vehicle.id, written, performance.now());
            saveDraft(vehicle.id);
            const rejected = results.filter((r) => !r.ok);
            if (!rejected.length) return;
            setFailed(results);
            void diagnosticsBackend().record({
              id: `param-write-${performance.now()}`,
              vehicleId: vehicle.id,
              time: Date.now(),
              level: 'warning',
              source: 'Parameter write',
              text: `${vehicle.name} rejected ${rejected.map((r) => r.name).join(', ')} · ${rejected[0]?.reason ?? ''}`,
            });
          }}
          onRefresh={refresh}
        />
        {failed && (
          <WriteFailedDialog
            vehicleName={vehicle.name}
            results={failed}
            armed={armed}
            onClose={() => setFailed(null)}
            onOpenLog={() => {
              setFailed(null);
              navigate('/diagnostics/events');
            }}
            onRetryWhenDisarmed={() => {
              useConfigStore.getState().setRetryOnDisarm(vehicle.id, true);
              setFailed(null);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className={styles.workspace}>
      {nav}
      {section === 'safety' ? (
        <SafetyPage
          vehicleName={vehicle.name}
          params={params}
          draft={draft}
          armed={armed}
          onChange={change}
          onReview={() => navigate('/configure/parameters/modified')}
          onShowParameters={() => navigate('/configure/parameters/FS_')}
        />
      ) : (
        <>
          <SetupSpine
            title={`${vehicle.name} · ${setup.firmware.name} ${setup.firmware.version}`}
            steps={steps}
            onOpen={open}
          />
          <Overview
            vehicle={vehicle}
            params={params}
            draft={draft}
            setup={setup}
            steps={steps}
            fenceVertices={fence?.length ?? null}
            onRefresh={refresh}
          />
        </>
      )}
      {section === 'calibration' && (
        <CalibrationDialog
          vehicleId={vehicle.id}
          category={vehicle.category}
          setup={setup}
          armed={armed}
          onClose={() => navigate('/configure')}
        />
      )}
    </div>
  );
}
