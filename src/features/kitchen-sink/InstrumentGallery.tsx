import { useRef, useState } from 'react';
import {
  AttitudeRing,
  FlightData,
  HeadingRing,
  PfdCluster,
  RibbonGauge,
  Spine,
  SpineItem,
  StatePlate,
  VitalsStack,
  VitalsTile,
  type FlightDataField,
} from '@/ui/instruments';
import {
  FLIGHT_DATA,
  ResizablePanel,
  ResizeHandle,
  SizeReadout,
  flightDataConstrain,
  flightDataReadout,
  pfdReadout,
  pfdScaleFrom,
  pfdSizeFor,
  useElementSize,
} from '@/ui/layout';
import { useLayoutStore } from '@/state/layout';
import { Button } from '@/ui/primitives';
import { Section } from './Section';
import styles from './KitchenSink.module.css';

const SPEED = {
  label: 'GND SPEED',
  value: 12.4,
  unit: 'm/s',
  min: 0,
  max: 25,
  target: 12,
  targetLabel: 'cmd',
  secondary: 'AS 13.1 m/s',
} as const;
const ALT = {
  label: 'ALT · AGL',
  value: 58.2,
  unit: 'm',
  min: 0,
  max: 120,
  target: 60,
  secondary: 'VS +0.4 m/s ↑',
} as const;

const DEMO_FIELDS: FlightDataField[] = [
  { id: 'time', label: 'FLIGHT TIME', value: '11:42' },
  { id: 'home', label: 'HOME', value: '412 m · 248°' },
  { id: 'throttle', label: 'THROTTLE', value: '46 %' },
  { id: 'nextwp', label: 'NEXT WP', value: '112 m' },
  { id: 'climb', label: 'CLIMB RATE', value: '+0.4 m/s' },
  { id: 'dist', label: 'DIST FLOWN', value: '1.21 km' },
  { id: 'battime', label: 'BATTERY TIME', value: '11:40' },
];

/** Stage 3 gallery: cluster instruments and the D-82 resize system. */
export function InstrumentGallery() {
  return (
    <>
      <Section title="Instruments">
        <div className={styles.row} style={{ alignItems: 'flex-start', gap: 48, paddingTop: 16 }}>
          <AttitudeRing roll={8} pitch={3} heading={87} commandedHeading={92} />
          <HeadingRing heading={47} courseOverGround={52} commandedHeading={58} />
          <RibbonGauge {...SPEED} />
          <RibbonGauge {...ALT} />
        </div>
        <p className={styles.sub}>Stale (link lost): values frozen in text/subtle.</p>
        <div className={styles.row} style={{ alignItems: 'flex-start', gap: 48, paddingTop: 16 }}>
          <AttitudeRing roll={8} pitch={3} heading={87} commandedHeading={92} stale />
          <RibbonGauge {...ALT} stale />
          <RibbonGauge {...ALT} value={null} target={undefined} secondary={undefined} />
        </div>
        <div className={styles.row} style={{ alignItems: 'flex-start' }}>
          <VitalsStack>
            <VitalsTile
              icon="battery"
              label="Battery"
              meta="11:40 left"
              value="72"
              unit="%"
              bar={0.72}
            />
            <VitalsTile
              icon="wifi"
              label="Telemetry link"
              meta="0.4 % loss"
              value="−62"
              unit="dBm"
            />
            <VitalsTile
              icon="satellite"
              label="GNSS · RTK fixed"
              meta="HDOP 0.7"
              value="18"
              unit="sats"
            />
            <VitalsTile
              icon="navigation"
              label="Wind · estimated"
              meta="gust 12.1"
              value="9.8"
              unit="m/s"
              level="caution"
            />
          </VitalsStack>
          <VitalsStack>
            <VitalsTile
              icon="battery"
              label="Battery · 6 s old"
              meta="frozen"
              value="72"
              unit="%"
              bar={0.72}
              stale
            />
            <VitalsTile
              icon="wifi"
              label="Link · telemetry radio"
              meta="lost 14 s"
              value={null}
              level="critical"
            />
            <VitalsTile
              icon="battery"
              label="Battery"
              meta="4:10 left"
              value="21"
              unit="%"
              bar={0.21}
              level="warning"
            />
          </VitalsStack>
          <div className={styles.surface} style={{ width: 320 }}>
            <Spine label="Mission sequence">
              <SpineItem state="done" number="05" title="Waypoint" detail="Passed 08:40" first />
              <SpineItem state="done" number="06" title="Waypoint" detail="Passed 10:58" />
              <SpineItem
                state="active"
                number="07"
                title="Waypoint"
                detail="112 m · ETA 0:09"
                facts={[
                  { label: 'ALT', value: '60 m' },
                  { label: 'SPD', value: '12 m/s' },
                  { label: 'HOLD', value: '0 s' },
                ]}
              />
              <SpineItem state="next" number="08" title="Waypoint" detail="230 m · ETA 0:28" />
              <SpineItem
                state="next"
                number="09"
                title="Camera trigger"
                detail="Distance 20 m"
                last
              />
            </Spine>
          </div>
        </div>
      </Section>
      <Section title="Layout · resizable panels (D-82)">
        <div className={styles.row} style={{ gap: 32 }}>
          {(['edge-x', 'edge-y', 'corner'] as const).map((o) => (
            <div key={o} className={styles.handleDemo}>
              <ResizeHandle orientation={o} />
            </div>
          ))}
          {(['edge-x', 'edge-y', 'corner'] as const).map((o) => (
            <div key={`a-${o}`} className={styles.handleDemo}>
              <ResizeHandle orientation={o} active />
            </div>
          ))}
          <SizeReadout label="PFD" value="140 % · 1102 × 389" />
        </div>
        <ResizeStage />
      </Section>
    </>
  );
}

/** A small Operate-like stage: PFD + flight data anchored bottom-left, live-resizable. */
function ResizeStage() {
  const stage = useRef<HTMLDivElement>(null);
  const avail = useElementSize(stage);
  const { pfdScale, flightData, setPfdScale, setFlightData, reset } = useLayoutStore();
  const [linkLost, setLinkLost] = useState(false);
  const pfd = pfdSizeFor(pfdScale);
  const fd = { w: flightData.w, h: flightData.h ?? pfd.h };
  const pfdAvail = { w: avail.w - 16 - 8 - FLIGHT_DATA.minW - 16, h: avail.h - 32 };
  return (
    <>
      <div className={styles.row}>
        <Button variant="secondary" size="sm" onClick={() => void reset()}>
          Reset layout
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setLinkLost((v) => !v)}>
          {linkLost ? 'Restore link' : 'Simulate link lost'}
        </Button>
        <span className={styles.sub}>
          Drag the top / right edges or the corner; Alt+arrows on a focused panel; double-click a
          handle to reset.
        </span>
      </div>
      <div ref={stage} className={styles.stage}>
        <ResizablePanel
          label="PFD"
          size={pfd}
          defaultSize={pfdSizeFor(1)}
          constrain={(s, axis) => pfdSizeFor(pfdScaleFrom(s, axis, pfdAvail))}
          readout={pfdReadout}
          onCommit={(s) => setPfdScale(pfdScaleFrom(s, 'x'))}
          style={{ left: 16, bottom: 16 }}
        >
          {(s) => (
            <PfdCluster
              scale={s.w / 620}
              speed={SPEED}
              vertical={ALT}
              attitude={{ roll: 8, pitch: 3 }}
              heading={87}
              commandedHeading={92}
              stale={linkLost}
              overlay={
                linkLost ? (
                  <StatePlate title="LINK LOST" body="Last data 14 s ago · instruments frozen" />
                ) : null
              }
            />
          )}
        </ResizablePanel>
        <ResizablePanel
          label="Flight data"
          size={fd}
          defaultSize={{ w: FLIGHT_DATA.defaultW, h: pfd.h }}
          constrain={(s) => flightDataConstrain(s, avail.h, avail.w - 16 - pfd.w - 8 - 16)}
          readout={flightDataReadout}
          onCommit={(s) => setFlightData({ w: s.w, h: s.h === pfd.h ? null : s.h })}
          style={{ left: 16 + pfd.w + 8, bottom: 16 }}
        >
          {(s) => <FlightData fields={DEMO_FIELDS} width={s.w} height={s.h} stale={linkLost} />}
        </ResizablePanel>
      </div>
    </>
  );
}
