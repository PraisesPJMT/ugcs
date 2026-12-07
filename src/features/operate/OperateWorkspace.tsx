import { useState } from 'react';
import { VehicleControlBar, type VehicleCommand } from '@/ui/shell';
import { vehicleBackend } from '@/services/vehicles';
import type { CommandKind, CommandResult } from '@/services/types';
import { navigate } from '@/app/router';
import { useAlertsStore } from '@/state/alerts';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { Spinner } from '@/ui/primitives';
import { DiveLogPanel } from './DiveLogPanel';
import { MissionSpinePanel } from './MissionSpinePanel';
import { PROFILES } from './profiles';
import { ModeSelector } from './Overlays';

/** Point commands confirmed with a toast (the command status shows the rest). */
const TOASTS: Partial<Record<CommandKind, string>> = {
  goto: 'Guided go-to accepted',
  'set-roi': 'Camera pointed at ROI',
  'set-home': 'Home position updated',
};
import { OperateMap } from './OperateMap';
import { has } from './model';
import styles from './Operate.module.css';

/** OPS-01 v2: full-bleed map, vitals, PFD, mission spine, vehicle control bar. */
export function OperateWorkspace() {
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const telemetry = useTelemetryStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const mission = useMissionStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const diveLog = useMissionStore((s) => (vehicle ? s.diveLogs[vehicle.id] : undefined));
  const alerts = useAlertsStore((s) => s.alerts);
  const [status, setStatus] = useState<CommandResult | null>(null);
  const [paused, setPaused] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const pushToast = useAlertsStore((st) => st.pushToast);

  if (!vehicle || !telemetry) {
    return (
      <div className={styles.workspace} aria-busy>
        <Spinner />
      </div>
    );
  }
  const lost = telemetry.link.state === 'lost';
  const send = (command: CommandKind, arg?: string) => {
    setStatus({ command, state: 'sending', text: 'Sending…' });
    void vehicleBackend()
      .command(vehicle.id, command, arg)
      .then((r) => {
        setStatus(r);
        if (r.state === 'accepted' && TOASTS[command])
          pushToast({ level: 'nominal', title: TOASTS[command] ?? r.text, body: r.text });
        if (r.state === 'accepted' && (command === 'pause' || command === 'resume'))
          setPaused(command === 'pause');
      });
  };
  const run = (command: CommandKind) => () => send(command);
  const commands: VehicleCommand[] = PROFILES[vehicle.profile].commands
    .filter((c) => has(vehicle, c.cap))
    .map((c) => ({
      id: c.id,
      label: c.label,
      critical: c.critical,
      disabled: lost,
      icon: c.icon,
      onRun: run(c.id),
    }));
  // Until a command is sent, the bar reports the vehicle's current mode as accepted.
  const shown = status ?? {
    command: 'set-mode' as const,
    state: 'accepted' as const,
    text: `Mode ${telemetry.modeShort} accepted`,
  };

  return (
    <div className={styles.workspace}>
      {modeOpen && !lost && (
        <ModeSelector
          vehicle={vehicle}
          telemetry={telemetry}
          onSelect={(id) => send('set-mode', id)}
          onClose={() => setModeOpen(false)}
        />
      )}
      <div className={styles.regions}>
        <OperateMap
          vehicle={vehicle}
          telemetry={telemetry}
          mission={mission}
          diveLog={diveLog}
          alerts={alerts}
          onLandHere={run('land')}
          onAcknowledgeAlert={(id) => void vehicleBackend().acknowledgeAlert(id)}
          onCommand={send}
        />
        {diveLog && !has(vehicle, 'mission') && (
          <DiveLogPanel
            log={diveLog}
            telemetry={telemetry}
            onMarkEvent={() =>
              setStatus({ command: 'set-mode', state: 'accepted', text: 'Event marked' })
            }
            onSurface={run('surface')}
          />
        )}
        {mission && has(vehicle, 'mission') && (
          <MissionSpinePanel
            vehicle={vehicle}
            mission={mission}
            telemetry={telemetry}
            paused={paused}
            onPause={run(paused ? 'resume' : 'pause')}
            onOpenInPlan={() => navigate('/plan')}
            onLandHere={run('land')}
            onAcknowledgeFailsafe={() => {
              const fs = telemetry.extra?.failsafe;
              const a = fs && alerts.find((x) => x.source === fs.source && x.level === 'critical');
              if (a) void vehicleBackend().acknowledgeAlert(a.id);
            }}
          />
        )}
      </div>
      <VehicleControlBar
        mode={lost ? 'MODE —' : telemetry.mode}
        modeState={lost ? 'unknown' : 'engaged'}
        onModeMenu={vehicle.modes?.length ? () => setModeOpen((o) => !o) : undefined}
        onOverflow={() => undefined}
        armed={lost ? 'unknown' : telemetry.armed ? 'armed' : 'disarmed'}
        armCommand={
          has(vehicle, 'cmd.arm')
            ? telemetry.armed
              ? {
                  id: 'disarm',
                  label: 'Hold to disarm',
                  critical: true,
                  disabled: lost,
                  onRun: run('disarm'),
                }
              : {
                  id: 'arm',
                  label: 'Hold to arm',
                  critical: true,
                  disabled: lost,
                  onRun: run('arm'),
                }
            : undefined
        }
        commands={commands}
        status={
          lost
            ? { state: 'timedOut', text: 'No response' }
            : { state: shown.state, text: shown.text }
        }
      />
    </div>
  );
}
