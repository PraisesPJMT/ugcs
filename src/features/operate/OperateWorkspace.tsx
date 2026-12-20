import { useEffect, useState } from 'react';
import { VehicleControlBar, type VehicleCommand } from '@/ui/shell';
import { vehicleBackend } from '@/services/vehicles';
import { focusWindow, mapWindow } from '@/services/window';
import type { CommandKind, CommandResult } from '@/services/types';
import { navigate } from '@/app/router';
import { ctrlShift, isTyping, plain, requestMap } from '@/app/hotkeys';
import { useAlertsStore } from '@/state/alerts';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { Spinner } from '@/ui/primitives';
import { MapView, ScaleBar } from '@/ui/map';
import { cx } from '@/ui/cx';
import { DiveLogPanel } from './DiveLogPanel';
import { MissionSpinePanel } from './MissionSpinePanel';
import { ChecklistPanel } from './ChecklistPanel';
import { activate, markDone, readyToArm, skipCheck } from './checklist';
import { PROFILES } from './profiles';
import { ModeSelector, OverflowMenu, type OverflowAction } from './Overlays';

/** Point commands confirmed with a toast (the command status shows the rest). */
const TOASTS: Partial<Record<CommandKind, string>> = {
  goto: 'Guided go-to accepted',
  'set-roi': 'Camera pointed at ROI',
  'set-home': 'Home position updated',
};
import { OperateMap } from './OperateMap';

/** Keyboard holds for safety commands (GLB-14, Figma 102:17849). */
const HOTKEYS: Partial<Record<string, string>> = {
  rtl: 'Ctrl+R',
  land: 'Ctrl+L',
  disarm: 'Ctrl+D',
};
import { has } from './model';
import styles from './Operate.module.css';

/** OPS-01 v2: full-bleed map, vitals, PFD, mission spine, vehicle control bar. */
export function OperateWorkspace() {
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const telemetry = useTelemetryStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const mission = useMissionStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const diveLog = useMissionStore((s) => (vehicle ? s.diveLogs[vehicle.id] : undefined));
  const checklist = useMissionStore((s) => (vehicle ? s.checklists[vehicle.id] : undefined));
  const setChecklist = useMissionStore((s) => s.setChecklist);
  const addEvent = useAlertsStore((s) => s.addEvent);
  const alerts = useAlertsStore((s) => s.alerts);
  const [status, setStatus] = useState<CommandResult | null>(null);
  const [paused, setPaused] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const pushToast = useAlertsStore((st) => st.pushToast);
  const linkUp = telemetry?.link.state !== 'lost';
  const canHold = !!vehicle && has(vehicle, 'cmd.hold');
  const vid = vehicle?.id;
  const loaded = useVehiclesStore((s) => s.loaded);

  // Operate shortcuts (GLB-14): M mode selector, Ctrl+Shift+H hold position.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.repeat) return;
      if (plain(e) && !e.shiftKey && e.code === 'KeyM') {
        e.preventDefault();
        setModeOpen((o) => !o);
      } else if (ctrlShift(e, 'KeyH') && canHold && linkUp && vid) {
        e.preventDefault();
        setStatus({ command: 'hold', state: 'sending', text: 'Sending…' });
        void vehicleBackend().command(vid, 'hold').then(setStatus);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canHold, linkUp, vid]);

  if (!vehicle && loaded) return <IdleMap />;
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
      hotkey: HOTKEYS[c.id],
      // Go to… picks the point on the map (guided go-to, OPS-15).
      onRun: c.id === 'goto' ? () => requestMap('goto') : run(c.id),
    }));
  // Disarmed with a checklist: it replaces the spine and gates arming (OPS-14).
  const preop = checklist && !telemetry.armed ? checklist : undefined;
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
      {moreOpen && (
        <OverflowMenu
          vehicle={vehicle}
          onSelect={(a: OverflowAction) => {
            if (a === 'mode') setModeOpen(true);
            else if (a === 'map') void mapWindow.open();
            else if (a === 'payload')
              void focusWindow('payload').then((ok) => ok || navigate('/payload'));
            else if (a === 'vehicle') navigate('/vehicles');
            else if (a === 'configure') navigate('/configure');
            else navigate('/diagnostics/events');
          }}
          onClose={() => setMoreOpen(false)}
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
        {preop && (
          <ChecklistPanel
            vehicle={vehicle}
            checklist={preop}
            mission={mission}
            telemetry={telemetry}
            onMarkDone={() => setChecklist(vehicle.id, markDone(preop, telemetry.time))}
            onSelect={(id) => setChecklist(vehicle.id, activate(preop, id, telemetry.time))}
            onSkip={(reason) => {
              const item = preop.items.find((i) => i.id === preop.activeId);
              setChecklist(vehicle.id, skipCheck(preop, reason, telemetry.time));
              if (item)
                addEvent({
                  id: `skip-${item.id}-${telemetry.time}`,
                  vehicleId: vehicle.id,
                  time: telemetry.time,
                  title: `Check skipped · ${item.title}`,
                  detail: reason.trim(),
                });
            }}
            onArm={run('arm')}
          />
        )}
        {!preop && mission && has(vehicle, 'mission') && (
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
        onOverflow={() => setMoreOpen((o) => !o)}
        armed={lost ? 'unknown' : telemetry.armed ? 'armed' : 'disarmed'}
        armCommand={
          has(vehicle, 'cmd.arm')
            ? telemetry.armed
              ? {
                  id: 'disarm',
                  label: 'Hold to disarm',
                  critical: true,
                  disabled: lost,
                  hotkey: HOTKEYS.disarm,
                  onRun: run('disarm'),
                }
              : {
                  id: 'arm',
                  label: 'Hold to arm',
                  critical: true,
                  disabled: lost || (!!preop && !readyToArm(preop)),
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

/** No vehicle yet (Welcome turned off): the map around the operator, ready. */
function IdleMap() {
  return (
    <div className={styles.workspace}>
      <div className={styles.mapRegion}>
        <MapView className={styles.map} label="Operate map" attribution>
          <div className={cx(styles.overlay, styles.scale)}>
            <ScaleBar />
          </div>
        </MapView>
      </div>
    </div>
  );
}
