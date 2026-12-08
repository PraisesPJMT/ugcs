import { useSettingsStore } from '@/state/settings';
import { useEffect, useRef, useState } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { StatePanel, Tabs } from '@/ui/primitives';
import { EmergencyControl, StatusBar, TitleBar } from '@/ui/shell';
import { ResizeHandle, SizeReadout } from '@/ui/layout';
import { ArmedStatus, LinkStatus, ModeStatus, VehicleChip } from '@/app/shell';
import { statusSegments } from '@/app/segments';
import { startDataFlow } from '@/app/dataFlow';
import { ctrlShift } from '@/app/hotkeys';
import { vehicleBackend } from '@/services/vehicles';
import { videoBackend } from '@/services/video';
import { focusWindow, windowControls } from '@/services/window';
import { activeAlerts, useAlertsStore } from '@/state/alerts';
import { useLayoutStore } from '@/state/layout';
import { useMissionStore } from '@/state/mission';
import { usePayloadStore } from '@/state/payload';
import { useTelemetryStore } from '@/state/telemetry';
import { useVehiclesStore } from '@/state/vehicles';
import { ControlPanel } from './ControlPanel';
import { PayloadStage } from './PayloadStage';
import { windowInfo } from './model';
import styles from './Payload.module.css';

/**
 * Payload window (WIN-01, Figma 79:3672): its own native window with the video
 * stage and the payload control panel either side of a splitter (D-82: video
 * ≥ 640 px, controls 360–560 px). Docking a feed out (Ctrl+Shift+D, the dock
 * out button or dragging the feed toolbar out) leaves the docked-out
 * placeholder (Figma 115:6023); gimbal and mini-map stay usable here.
 */
export function PayloadWindow() {
  const vehicles = useVehiclesStore((s) => s.vehicles);
  const selectedId = useVehiclesStore((s) => s.selectedId);
  // The payload window follows the selected vehicle when it carries a camera.
  const vehicle =
    vehicles.find((v) => v.id === selectedId && v.capabilities.includes('camera')) ??
    vehicles.find((v) => v.capabilities.includes('camera'));
  const t = useTelemetryStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const mission = useMissionStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const camera = usePayloadStore((s) => (vehicle ? s.cameras[vehicle.id] : undefined));
  const allFeeds = usePayloadStore((s) => s.feeds);
  const alerts = useAlertsStore((s) => s.alerts);
  const logo = useSettingsStore((s) => s.settings.general.logo);
  const controlsWidth = useLayoutStore((s) => s.payloadControlsWidth);
  const videoWindows = useLayoutStore((s) => s.videoWindows);
  const [dragging, setDragging] = useState<number | null>(null);

  const feeds = Object.values(allFeeds).filter((f) => f.vehicleId === vehicle?.id);
  const [pickedFeed, setPickedFeed] = useState<string | null>(null);
  const feed =
    feeds.find((f) => f.id === pickedFeed) ??
    feeds.find((f) => f.id === camera?.feedId) ??
    feeds[0];

  useEffect(() => {
    void startDataFlow('payload');
    let off: (() => void) | undefined;
    void videoBackend()
      .onWindowClosed(({ feedId, display, bounds }) => {
        const prev = useLayoutStore.getState().videoWindows[feedId]?.bounds ?? {};
        useLayoutStore
          .getState()
          .setVideoWindow(feedId, { bounds: { ...prev, [display]: bounds } });
      })
      .then((u) => (off = u));
    return () => off?.();
  }, []);

  const dockOut = (feedId: string) => {
    const saved = useLayoutStore.getState().videoWindows[feedId];
    const bounds = saved ? Object.values(saved.bounds).at(-1) : undefined;
    void videoBackend().undock(feedId, {
      ...(bounds ? { bounds } : {}),
      alwaysOnTop: saved?.alwaysOnTop ?? false,
    });
  };
  const dockBack = (feedId: string) => void videoBackend().dock(feedId);
  const toggle = (feedId: string) => {
    const f = allFeeds[feedId];
    if (f?.undocked) dockBack(feedId);
    else dockOut(feedId);
  };

  // Ctrl+Shift+D docks the current feed out and back (D-82).
  const keys = useRef({ feed, toggle });
  useEffect(() => {
    keys.current = { feed, toggle };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ctrlShift(e, 'KeyD')) return;
      const f = keys.current.feed;
      if (!f) return;
      e.preventDefault();
      keys.current.toggle(f.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const active = activeAlerts(alerts);
  const wp = mission ? `${mission.currentSeq} / ${mission.items.length}` : null;
  const segs = statusSegments(t, alerts, wp);
  const lost = t?.link.state === 'lost';

  return (
    <div className={styles.window}>
      <TitleBar
        logoSrc={logo ?? undefined}
        vehicle={
          vehicle ? (
            // The vehicle is chosen in the main window: the chip brings it forward.
            <VehicleChip v={vehicle} t={t} open={false} onToggle={() => void focusWindow('main')} />
          ) : undefined
        }
        tabs={
          <Tabs
            aria-label="Window"
            variant="workspace"
            value="payload"
            onChange={() => undefined}
            tabs={[{ value: 'payload', label: 'Payload', icon: 'map', closable: true }]}
            onClose={() => void windowControls.close()}
          />
        }
        link={t ? <LinkStatus t={t} /> : undefined}
        mode={t ? <ModeStatus t={t} /> : undefined}
        armed={t ? <ArmedStatus t={t} /> : undefined}
        alertCount={active.length}
      />
      <div className={styles.main}>
        {vehicle && feed ? (
          <Group className={styles.group} orientation="horizontal">
            <Panel id="stage" minSize={640} groupResizeBehavior="preserve-relative-size">
              <PayloadStage
                vehicle={vehicle}
                telemetry={t}
                feeds={feeds}
                feed={feed}
                camera={camera}
                host="payload"
                onDockOut={() => dockOut(feed.id)}
                onDockBack={() => dockBack(feed.id)}
                onBringToFront={() => void videoBackend().focus(feed.id)}
                windowInfo={windowInfo(videoWindows[feed.id]?.bounds)}
                onFeed={setPickedFeed}
              />
            </Panel>
            <Separator
              className={styles.separator}
              aria-label="Resize payload controls"
              onPointerDown={() => setDragging(controlsWidth)}
              onPointerUp={() => setDragging(null)}
              onLostPointerCapture={() => setDragging(null)}
            >
              <ResizeHandle orientation="edge-x" active={dragging !== null} />
              {dragging !== null && (
                <SizeReadout
                  className={styles.splitReadout}
                  label="CONTROLS"
                  value={`${Math.round(controlsWidth)} px`}
                />
              )}
            </Separator>
            <Panel
              id="controls"
              defaultSize={controlsWidth}
              minSize={360}
              maxSize={560}
              groupResizeBehavior="preserve-pixel-size"
              onResize={(s) => {
                if (Math.abs(s.inPixels - controlsWidth) >= 1)
                  useLayoutStore.getState().setPayloadControlsWidth(Math.round(s.inPixels));
              }}
            >
              {camera ? (
                <ControlPanel camera={camera} telemetry={t} feeds={feeds} onDockToggle={toggle} />
              ) : (
                <div className={styles.empty}>
                  <StatePanel
                    type="loading"
                    icon="camera"
                    title="Connecting to the camera"
                    body="Camera and gimbal controls appear when the payload reports in."
                  />
                </div>
              )}
            </Panel>
          </Group>
        ) : (
          <div className={styles.empty}>
            <StatePanel
              type="empty"
              icon="camera"
              title="No payload"
              body="No connected vehicle reports a camera or gimbal. Payload controls appear when one does."
            />
          </div>
        )}
      </div>
      <div className={styles.statusRow}>
        <StatusBar left={segs.left} right={segs.right} />
        <EmergencyControl
          vehicle={vehicle?.name ?? 'vehicle'}
          linked={!!t && !lost}
          onEmergencyStop={() =>
            vehicle && void vehicleBackend().command(vehicle.id, 'emergency-stop')
          }
        />
      </div>
    </div>
  );
}
