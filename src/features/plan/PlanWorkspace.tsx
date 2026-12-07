import { useCallback, useEffect, useMemo, useState } from 'react';
import { VitalsStack, VitalsTile } from '@/ui/instruments';
import {
  Button,
  KeyValueList,
  SegmentedControl,
  StatePanel,
  StatusBadge,
  Tooltip,
} from '@/ui/primitives';
import { cx } from '@/ui/cx';
import { isTyping } from '@/app/hotkeys';
import { missionBackend } from '@/services/missions';
import type { MissionItem } from '@/services/types';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { ElevationProfile } from './ElevationProfile';
import { ItemEditor } from './ItemEditor';
import { PlanMap, type PlanTool } from './PlanMap';
import { PlanSpine } from './PlanSpine';
import { UploadDialog } from './UploadDialog';
import {
  changedSeqs,
  duplicateItem,
  headerSummary,
  moveItem,
  newWaypoint,
  planRows,
  planVitals,
  removeItem,
  summarise,
  updateItem,
} from './model';
import styles from './Plan.module.css';

export type PlanView = 'mission' | 'fence';

/**
 * Plan workspace (MIS-01 v2, Figma 78:3395): full-bleed mission map with plan
 * vitals, tool selector, floating item editor and the elevation profile dock;
 * the mission spine on the right with Download / Upload (MIS-04, 78:4326).
 * Edits change the GCS draft only; Save stores it, Upload sends it.
 */
export function PlanWorkspace({
  view,
  onOpenLibrary,
}: {
  view: PlanView;
  onOpenLibrary: () => void;
}) {
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const id = vehicle?.id ?? '';
  const draft = useMissionStore((s) => s.drafts[id]);
  const mission = useMissionStore((s) => s.byVehicle[id]);
  const transfer = useMissionStore((s) => s.transfers[id]);
  const t = useTelemetryStore((s) => s.byVehicle[id]);
  const [tool, setTool] = useState<PlanTool>('waypoint');
  // Until the operator picks an item, the editor follows the vehicle's current item.
  const [picked, setSelected] = useState<number | null | undefined>(undefined);
  const selected = picked === undefined ? (mission?.currentSeq ?? 1) : picked;
  const [uploadOpen, setUploadOpen] = useState(false);

  const edit = useCallback(
    (items: MissionItem[]) => useMissionStore.getState().editDraft(id, items),
    [id],
  );
  const items = draft?.items;
  const onPlace = useCallback(
    (ll: [number, number], insert: boolean) => {
      if (!items) return;
      const after = insert ? Math.max(0, (selected ?? 1) - 1) : (selected ?? items.length);
      const r = newWaypoint(items, after, ll);
      edit(r.items);
      setSelected(r.seq);
    },
    [items, selected, edit],
  );

  // Esc finishes placing (back to Select).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isTyping(e) && tool === 'waypoint') setTool('select');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool]);

  const summary = useMemo(
    () => (draft ? summarise(draft, t, mission?.currentSeq ?? 0) : null),
    [draft, t, mission?.currentSeq],
  );
  const rows = useMemo(() => (draft ? planRows(draft) : []), [draft]);

  if (!vehicle || !draft || !summary) {
    return (
      <div className={styles.empty}>
        <StatePanel
          type="empty"
          icon="route"
          title="No mission to plan"
          body={
            vehicle
              ? `${vehicle.name} does not run waypoint missions. Open the mission library to plan for another vehicle.`
              : 'Connect a vehicle or open a saved mission from the library.'
          }
          action={{ label: 'Open mission library', onClick: onOpenLibrary }}
        />
      </div>
    );
  }

  const changes = changedSeqs(draft).length;
  const item = draft.items.find((i) => i.seq === selected);
  const lost = t?.link.state === 'lost';
  const running = transfer?.state === 'running';

  return (
    <div className={styles.plan}>
      <header className={styles.header}>
        <h1 className={cx(styles.title, 'ugcs-type-title-section')}>{draft.name}</h1>
        <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{headerSummary(summary)}</span>
        {changes > 0 && (
          <StatusBadge level="caution">{`${changes} changes not uploaded`}</StatusBadge>
        )}
        <span className={styles.grow} />
        <Button variant="ghost" icon="map" className={styles.accentGhost} onClick={onOpenLibrary}>
          Open…
        </Button>
        <Button
          icon="check"
          onClick={() =>
            void missionBackend()
              .saveDraft(draft)
              .then((d) => useMissionStore.getState().setDraft(d))
          }
        >
          Save
        </Button>
      </header>
      <div className={styles.regions}>
        <div className={styles.mapArea}>
          <PlanMap
            draft={draft}
            view={view}
            tool={tool}
            selected={selected}
            onSelect={(seq) => {
              setSelected(seq);
              if (tool === 'waypoint') setTool('select');
            }}
            onPlace={onPlace}
          />
          <div className={cx(styles.overlay, styles.vitals)}>
            <VitalsStack>
              {planVitals(summary).map(({ id: key, ...tile }) => (
                <VitalsTile key={key} {...tile} />
              ))}
            </VitalsStack>
          </div>
          {view === 'mission' && (
            <div className={cx(styles.overlay, styles.tools)}>
              <SegmentedControl
                aria-label="Plan tool"
                value={tool}
                onChange={setTool}
                options={[
                  { value: 'select', label: 'Select' },
                  { value: 'waypoint', label: 'Waypoint' },
                  { value: 'survey', label: 'Survey', disabled: true },
                ]}
              />
              {tool === 'waypoint' && (
                <span className={cx(styles.hint, 'ugcs-type-body-dense')} role="status">
                  Click map to append a waypoint after {selected ?? draft.items.length} ·
                  Shift-click inserts · Esc to finish
                </span>
              )}
            </div>
          )}
          {view === 'mission' && item && !running && (
            <div className={cx(styles.overlay, styles.editorSlot)}>
              <ItemEditor
                key={item.seq}
                item={item}
                onChange={(patch) => edit(updateItem(draft.items, item.seq, patch))}
                onDuplicate={() => {
                  const r = duplicateItem(draft.items, item.seq);
                  edit(r.items);
                  setSelected(r.seq);
                }}
                onInsertAfter={() => {
                  const next = draft.items.find((x) => x.seq === item.seq + 1);
                  const at: [number, number] =
                    item.lon !== undefined && item.lat !== undefined
                      ? next?.lon !== undefined && next.lat !== undefined
                        ? [(item.lon + next.lon) / 2, (item.lat + next.lat) / 2]
                        : [item.lon + 0.0005, item.lat]
                      : draft.home;
                  const r = newWaypoint(draft.items, item.seq, at);
                  edit(r.items);
                  setSelected(r.seq);
                }}
                onMoveUp={
                  item.seq > 1
                    ? () => {
                        const r = moveItem(draft.items, item.seq, -1);
                        edit(r.items);
                        setSelected(r.seq);
                      }
                    : undefined
                }
                onMoveDown={
                  item.seq < draft.items.length
                    ? () => {
                        const r = moveItem(draft.items, item.seq, 1);
                        edit(r.items);
                        setSelected(r.seq);
                      }
                    : undefined
                }
                onDelete={() => {
                  edit(removeItem(draft.items, item.seq));
                  setSelected(Math.min(item.seq, draft.items.length - 1) || null);
                }}
              />
            </div>
          )}
          {view === 'fence' && <FencePanel draft={draft} />}
          <div className={cx(styles.overlay, styles.profileDock)}>
            <ElevationProfile draft={draft} />
          </div>
        </div>
        <PlanSpine
          rows={rows}
          changes={changes}
          selected={selected}
          onSelect={setSelected}
          onAdd={() => setTool('waypoint')}
          onDownload={() => {
            if (!mission) return;
            useMissionStore
              .getState()
              .setDraft({ ...draft, items: mission.items, uploaded: mission.items });
          }}
          onUpload={() => {
            useMissionStore.getState().clearTransfer(id);
            setUploadOpen(true);
          }}
          uploadBlocked={lost ? 'Link lost: reconnect to upload' : undefined}
          transfer={transfer}
          vehicle={vehicle.name}
        />
      </div>
      {/* The dialog closes itself when the upload completes. */}
      {uploadOpen && transfer?.state !== 'done' && (
        <UploadDialog
          vehicle={vehicle.name}
          draft={draft}
          telemetry={t}
          currentSeq={mission?.currentSeq ?? 1}
          transfer={transfer}
          onUpload={() => void missionBackend().upload(id, draft.items)}
          onCancelUpload={() => void missionBackend().cancelTransfer(id)}
          onClose={() => {
            setUploadOpen(false);
            useMissionStore.getState().clearTransfer(id);
          }}
        />
      )}
    </div>
  );
}

/** Geofence & rally tab: what the plan carries besides its items. */
function FencePanel({
  draft,
}: {
  draft: { geofence: [number, number][] | null; rally: [number, number][] };
}) {
  return (
    <section
      className={cx(styles.overlay, styles.editorSlot, styles.editor)}
      aria-label="Geofence and rally points"
    >
      <header className={styles.editorHeader}>
        <span className="ugcs-type-title-pane-header">Geofence & rally</span>
      </header>
      <div className={styles.editorBody}>
        <KeyValueList
          rows={[
            [
              'Geofence',
              draft.geofence ? `Inclusion polygon · ${draft.geofence.length} vertices` : 'None',
            ],
            ['Rally points', String(draft.rally.length)],
          ]}
        />
        <Tooltip label="Fence and rally editing is not available yet">
          <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
            Vertices and rally points are shown on the map; they upload with the mission unchanged.
          </span>
        </Tooltip>
      </div>
    </section>
  );
}
