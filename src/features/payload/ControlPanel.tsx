import { useState } from 'react';
import { Spine, SpineItem } from '@/ui/instruments';
import {
  Button,
  Dropdown,
  KeyValueList,
  SegmentedControl,
  StatePanel,
  Tabs,
} from '@/ui/primitives';
import { Pane } from '@/ui/shell';
import { ZoomControl } from '@/ui/video';
import { cx } from '@/ui/cx';
import { videoBackend } from '@/services/video';
import type { CameraCommand, CameraState, Telemetry } from '@/services/types';
import type { VideoFeed } from '@/state/payload';
import { captureRows, hms, recordingElapsed } from './model';
import styles from './Payload.module.css';

type Tab = 'video' | 'camera' | 'payloads' | 'sensors' | 'media';

export interface ControlPanelProps {
  camera: CameraState;
  telemetry: Telemetry | undefined;
  feeds: VideoFeed[];
  onDockToggle: (feedId: string) => void;
}

const opts = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

/**
 * Payload control panel (Figma 79:3686): Camera & gimbal tab with the camera
 * section (PAY-10) and the capture log spine (PAY-12 v2).
 */
export function ControlPanel({ camera: c, telemetry: t, feeds, onDockToggle }: ControlPanelProps) {
  const [tab, setTab] = useState<Tab>('camera');
  const send = (cmd: CameraCommand) => void videoBackend().cameraCommand(c.vehicleId, cmd);
  const rec = recordingElapsed(c, t);
  const lost = t?.link.state === 'lost';

  return (
    <aside className={styles.controls} aria-label="Payload controls">
      <div className={styles.tabs}>
        <Tabs
          aria-label="Payload panels"
          variant="panel"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'video', label: 'Video' },
            { value: 'camera', label: 'Camera & gimbal' },
            { value: 'payloads', label: 'Payloads' },
            { value: 'sensors', label: 'Sensors' },
            { value: 'media', label: 'Media' },
          ]}
        />
      </div>
      <div className={styles.panelBody}>
        {tab === 'camera' && (
          <>
            <Pane title="Camera" meta={`${c.name} · ${c.model} · ${c.protocol}`}>
              <div className={styles.cameraBody}>
                <SegmentedControl
                  aria-label="Camera mode"
                  fill
                  value={c.mode}
                  onChange={(mode) => send({ kind: 'mode', mode })}
                  options={[
                    { value: 'photo', label: 'Photo' },
                    { value: 'video', label: 'Video' },
                    { value: 'survey', label: 'Survey' },
                  ]}
                />
                <div className={styles.row}>
                  <span className={cx(styles.muted, 'ugcs-type-label-default')}>Zoom</span>
                  <ZoomControl
                    value={c.zoom.cmd}
                    max={c.zoom.max}
                    opticalMax={c.zoom.opticalMax}
                    onChange={(value) => send({ kind: 'zoom', value })}
                    disabled={lost}
                  />
                </div>
                <div className={styles.pair}>
                  <div id="camera-exposure">
                    <Dropdown
                      label="Exposure"
                      value={c.exposure}
                      options={opts(c.options.exposure)}
                      disabled={lost}
                      onChange={(value) => send({ kind: 'setting', key: 'exposure', value })}
                    />
                  </div>
                  <div id="camera-whiteBalance">
                    <Dropdown
                      label="White balance"
                      value={c.whiteBalance}
                      options={opts(c.options.whiteBalance)}
                      disabled={lost}
                      onChange={(value) => send({ kind: 'setting', key: 'whiteBalance', value })}
                    />
                  </div>
                </div>
                <div className={styles.pair}>
                  <div id="camera-resolution">
                    <Dropdown
                      label="Resolution"
                      value={c.resolution}
                      options={opts(c.options.resolution)}
                      disabled={lost}
                      onChange={(value) => send({ kind: 'setting', key: 'resolution', value })}
                    />
                  </div>
                  <div id="camera-focus">
                    <Dropdown
                      label="Focus"
                      value={c.focus}
                      options={opts(c.options.focus)}
                      disabled={lost}
                      onChange={(value) => send({ kind: 'setting', key: 'focus', value })}
                    />
                  </div>
                </div>
                <KeyValueList
                  rows={[
                    ['Storage', `${c.storage.label} · ${c.storage.freeGb.toFixed(1)} GB free`],
                    [
                      'Recording',
                      c.recording && rec !== null
                        ? `${hms(rec)} · ${c.recording.codec}`
                        : 'Not recording',
                    ],
                  ]}
                />
                <div className={styles.pair}>
                  {c.recording ? (
                    <Button
                      variant="destructive"
                      size="lg"
                      icon="stop"
                      disabled={lost}
                      onClick={() => send({ kind: 'record-stop' })}
                    >
                      Stop recording
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="lg"
                      icon="record"
                      disabled={lost || c.mode !== 'video'}
                      onClick={() => send({ kind: 'record-start' })}
                    >
                      Start recording
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="lg"
                    icon="camera"
                    disabled={lost}
                    onClick={() => send({ kind: 'capture-still' })}
                  >
                    Capture still
                  </Button>
                </div>
              </div>
            </Pane>
            <CaptureLog camera={c} telemetry={t} />
          </>
        )}
        {tab === 'media' && <CaptureLog camera={c} telemetry={t} all />}
        {tab === 'video' && (
          <div className={styles.cameraBody}>
            <KeyValueList
              rows={feeds.map((f) => [
                f.name,
                <span key={f.id} className={styles.row}>
                  <span className="ugcs-type-readout-xs">
                    {f.codec} · {f.latencyMs} ms
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => onDockToggle(f.id)}>
                    {f.undocked ? 'Dock back' : 'Dock out'}
                  </Button>
                </span>,
              ])}
            />
          </div>
        )}
        {tab === 'payloads' && (
          <div className={styles.empty}>
            <StatePanel
              type="empty"
              icon="camera"
              title="One payload"
              body={`This vehicle reports one payload: ${c.name} · ${c.model}.`}
            />
          </div>
        )}
        {tab === 'sensors' && (
          <div className={styles.empty}>
            <StatePanel
              type="empty"
              icon="activity"
              title="No payload sensors"
              body="Sensors that report through the payload bus appear here."
            />
          </div>
        )}
      </div>
    </aside>
  );
}

function CaptureLog({
  camera: c,
  telemetry: t,
  all,
}: {
  camera: CameraState;
  telemetry: Telemetry | undefined;
  all?: boolean;
}) {
  const rows = captureRows(c, t, all ? c.log.length : 3);
  return (
    <section aria-label="Capture log">
      <div className={styles.logHeader}>
        <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Capture log</span>
        <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>
          {c.stills} stills · {c.clips} clips
        </span>
      </div>
      <div className={styles.log}>
        <Spine label="Captures">
          {rows.map((r, i) => (
            <SpineItem
              key={r.key}
              state={r.state}
              tone={r.tone}
              number={r.number}
              title={r.title}
              detail={r.detail}
              facts={r.facts}
              first={i === 0}
              last={i === rows.length - 1}
            />
          ))}
        </Spine>
      </div>
    </section>
  );
}
