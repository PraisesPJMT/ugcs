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
import { MissionSpinePanel } from './MissionSpinePanel';
import { OperateMap } from './OperateMap';
import { has } from './model';
import styles from './Operate.module.css';

/** OPS-01 v2: full-bleed map, vitals, PFD, mission spine, vehicle control bar. */
export function OperateWorkspace() {
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const telemetry = useTelemetryStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const mission = useMissionStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const alerts = useAlertsStore((s) => s.alerts);
  const [status, setStatus] = useState<CommandResult | null>({
    command: 'set-mode',
    state: 'accepted',
    text: 'Mode AUTO accepted',
  });
  const [paused, setPaused] = useState(false);

  if (!vehicle || !telemetry) {
    return (
      <div className={styles.workspace} aria-busy>
        <Spinner />
      </div>
    );
  }
  const lost = telemetry.link.state === 'lost';
  const run = (command: CommandKind) => () => {
    setStatus({ command, state: 'sending', text: 'Sending…' });
    void vehicleBackend()
      .command(vehicle.id, command)
      .then((r) => {
        setStatus(r);
        if (r.state === 'accepted' && (command === 'pause' || command === 'resume'))
          setPaused(command === 'pause');
      });
  };
  const cmd = (
    id: CommandKind,
    label: string,
    critical: boolean,
    cap: Parameters<typeof has>[1],
    icon?: VehicleCommand['icon'],
  ): VehicleCommand[] =>
    has(vehicle, cap) ? [{ id, label, critical, disabled: lost, onRun: run(id), icon }] : [];

  return (
    <div className={styles.workspace}>
      <div className={styles.regions}>
        <OperateMap vehicle={vehicle} telemetry={telemetry} mission={mission} alerts={alerts} />
        {mission && has(vehicle, 'mission') && (
          <MissionSpinePanel
            mission={mission}
            telemetry={telemetry}
            paused={paused}
            onPause={run(paused ? 'resume' : 'pause')}
            onOpenInPlan={() => navigate('/plan')}
          />
        )}
      </div>
      <VehicleControlBar
        mode={lost ? 'MODE —' : telemetry.mode}
        modeState={lost ? 'unknown' : 'engaged'}
        onModeMenu={() => undefined}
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
        commands={[
          ...cmd('takeoff', 'Hold to take off', true, 'cmd.takeoff'),
          ...cmd('land', 'Hold to land', true, 'cmd.land'),
          ...cmd('rtl', 'Hold to return', true, 'cmd.rtl'),
          ...cmd('hold', 'Hold position', false, 'cmd.hold', 'pause'),
          ...cmd('goto', 'Go to…', false, 'cmd.goto', 'crosshair'),
        ]}
        status={
          lost
            ? { state: 'timedOut', text: 'No response' }
            : status
              ? { state: status.state, text: status.text }
              : undefined
        }
      />
    </div>
  );
}
