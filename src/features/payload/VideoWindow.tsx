import { useEffect, useRef } from 'react';
import { Button, IconButton, StatePanel } from '@/ui/primitives';
import { LogoSlot, WindowControls } from '@/ui/shell';
import { useLogo } from '@/services/logo';
import { cx } from '@/ui/cx';
import { startDataFlow } from '@/app/dataFlow';
import { ctrlShift } from '@/app/hotkeys';
import { navigate } from '@/app/router';
import { videoBackend } from '@/services/video';
import { isTauri, windowControls } from '@/services/window';
import { useLayoutStore } from '@/state/layout';
import { usePayloadStore } from '@/state/payload';
import { useTelemetryStore } from '@/state/telemetry';
import { useVehiclesStore } from '@/state/vehicles';
import { PayloadStage } from './PayloadStage';
import { feedMeta } from './model';
import styles from './Payload.module.css';

/**
 * Undocked video window (WIN-03, Figma 115:6571): native window labelled
 * `video-<feedId>`. Video overlays and the capture bar travel with the feed;
 * the stream never restarts (the Rust VideoService owns the pipeline). Dock
 * back, Ctrl+Shift+D or closing the window re-docks it; recording continues.
 */
export function VideoWindow({ feedId }: { feedId: string }) {
  const feed = usePayloadStore((s) => s.feeds[feedId]);
  const vehicle = useVehiclesStore((s) => s.vehicles.find((v) => v.id === feed?.vehicleId));
  const t = useTelemetryStore((s) => (feed ? s.byVehicle[feed.vehicleId] : undefined));
  const camera = usePayloadStore((s) => (feed ? s.cameras[feed.vehicleId] : undefined));
  const allFeeds = usePayloadStore((s) => s.feeds);
  const onTop = useLayoutStore((s) => s.videoWindows[feedId]?.alwaysOnTop ?? false);
  const feeds = Object.values(allFeeds).filter((f) => f.vehicleId === feed?.vehicleId);

  useEffect(() => {
    void startDataFlow('payload');
  }, []);

  // Restores the saved always-on-top preference once the layout has loaded.
  useEffect(() => {
    void windowControls.setAlwaysOnTop(onTop);
  }, [onTop]);

  const dockBack = useRef(() => {
    void videoBackend()
      .dock(feedId)
      .then(() => {
        // In Tauri the window closes itself; the web build returns to the payload route.
        if (!isTauri()) navigate('/payload');
      });
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ctrlShift(e, 'KeyD')) return;
      e.preventDefault();
      dockBack.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const logo = useLogo();
  // "Survey-01 · 1080p30 · H.265 · RTSP" (the feed codec carries the transport).
  const meta = feed ? [vehicle?.name, feedMeta(feed), feed.codec].filter(Boolean).join(' · ') : '';

  return (
    <div className={styles.window}>
      <header className={styles.videoTitle} data-tauri-drag-region>
        <LogoSlot src={logo ?? undefined} />
        <h1 className={cx(styles.videoName, 'ugcs-type-title-section')} data-tauri-drag-region>
          Video — {feed?.name ?? feedId}
        </h1>
        <span className={cx(styles.muted, 'ugcs-type-readout-xs')} data-tauri-drag-region>
          {meta}
        </span>
        <span className={styles.grow} data-tauri-drag-region />
        <Button variant="secondary" size="sm" icon="detach" onClick={() => dockBack.current()}>
          Dock back
        </Button>
        <IconButton
          icon="layers"
          label={onTop ? 'Always on top: on' : 'Always on top'}
          selected={onTop}
          onClick={() => useLayoutStore.getState().setVideoWindow(feedId, { alwaysOnTop: !onTop })}
        />
        <span className={styles.titleDivider} />
        <WindowControls closeLabel="Close and dock back" />
      </header>
      <div className={styles.videoStage}>
        {feed && vehicle ? (
          <PayloadStage
            vehicle={vehicle}
            telemetry={t}
            feeds={feeds}
            feed={feed}
            camera={camera}
            host="window"
          />
        ) : (
          <div className={styles.empty} data-theme="dark">
            <StatePanel
              type="loading"
              icon="video"
              title="Connecting to the feed"
              body={`Waiting for ${feedId} from the video service.`}
            />
          </div>
        )}
      </div>
    </div>
  );
}
