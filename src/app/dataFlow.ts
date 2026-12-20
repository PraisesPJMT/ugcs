import { vehicleBackend } from '@/services/vehicles';
import { videoBackend } from '@/services/video';
import { mapWindow } from '@/services/window';
import { startOperatorLocation } from '@/services/geolocation';
import { missionBackend } from '@/services/missions';
import { registryBackend } from '@/services/registry';
import { configBackend } from '@/services/config';
import { useConfigStore } from '@/state/config';
import { usePayloadStore } from '@/state/payload';
import { useAlertsStore } from '@/state/alerts';
import { useLayoutStore } from '@/state/layout';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { useVehiclesStore } from '@/state/vehicles';
import type { VehicleInfo } from '@/services/types';

let started = false;

/** Registry lists (VEH-01/04/07) as the backend has them now. */
async function refreshRegistry() {
  const r = registryBackend();
  const vs = useVehiclesStore.getState();
  const [records, links, discovery, devices] = await Promise.all([
    r.listRecords(),
    r.listLinks(),
    r.listDiscovery(),
    r.listDevices(),
  ]);
  vs.setRecords(records);
  vs.setLinks(links);
  vs.setDiscovery(discovery);
  vs.setDevices(devices);
}

/** Parameters up front: failsafe state is needed outside Configure (DLG-08). */
async function loadConfig(v: VehicleInfo) {
  const cb = configBackend();
  const [params, draft, setup] = await Promise.all([
    cb.getParams(v.id),
    cb.getDraft(v.id),
    cb.getSetup(v.id),
  ]);
  useConfigStore.getState().setLoaded(v.id, params, draft, setup, performance.now());
}

/** Mission, dive log, checklist, plan draft and camera of one vehicle. */
async function loadVehicle(v: VehicleInfo) {
  const b = vehicleBackend();
  const m = await b.getMission(v.id);
  if (m) useMissionStore.getState().setMission(v.id, m);
  const d = await b.getDiveLog(v.id);
  if (d) useMissionStore.getState().setDiveLog(v.id, d);
  const c = await b.getChecklist(v.id);
  if (c) useMissionStore.getState().setChecklist(v.id, c);
  const draft = await missionBackend()
    .getDraft(v.id)
    .catch(() => null);
  if (draft) useMissionStore.getState().setDraft(draft);
  if (v.capabilities.includes('camera')) {
    const cam = await videoBackend()
      .getCamera(v.id)
      .catch(() => null);
    if (cam) usePayloadStore.getState().setCamera(cam);
  }
}

/** Wires the backend's commands/events into the domain stores (once per window). */
export async function startDataFlow(workspace = 'operate'): Promise<void> {
  if (started) return;
  started = true;
  startOperatorLocation();
  const b = vehicleBackend();
  await b.onTelemetry((t) => useTelemetryStore.getState().push(t));
  await b.onAlerts((a) => useAlertsStore.getState().setAlerts(a));
  const vehicles = await b.listVehicles();
  useVehiclesStore.getState().setVehicles(vehicles);
  // Vehicles come and go (power on, simulator started): load what is new.
  await b.onVehicles((next) => {
    const known = new Set(useVehiclesStore.getState().vehicles.map((v) => v.id));
    useVehiclesStore.getState().setVehicles(next);
    for (const v of next.filter((x) => !known.has(x.id))) {
      void loadVehicle(v);
      if (workspace === 'operate') void loadConfig(v);
    }
    void refreshRegistry();
    void b.listAlerts().then((a) => useAlertsStore.getState().setAlerts(a));
    // Feeds belong to vehicles: a simulator started after launch brings its camera.
    void videoBackend()
      .listFeeds()
      .then((f) => usePayloadStore.getState().setFeeds(f));
    // The first vehicle of the session decides the layout profile.
    const first = next[0];
    if (known.size === 0 && first) void useLayoutStore.getState().load(workspace, first.profile);
  });
  useAlertsStore.getState().setAlerts(await b.listAlerts());
  useAlertsStore.getState().setEvents(await b.listEvents());
  if (workspace === 'operate') {
    await refreshRegistry();
    const r = registryBackend();
    await r.onLinks((l) => useVehiclesStore.getState().setLinks(l));
    await r.onChanged(() => void refreshRegistry());
    await configBackend().onCalibration((p) => useConfigStore.getState().setCalibration(p));
    for (const v of vehicles) await loadConfig(v);
    // DLG-06 "Retry when disarmed": write the pending draft once the vehicle disarms.
    useTelemetryStore.subscribe((now, before) => {
      const cfg = useConfigStore.getState();
      for (const [id, on] of Object.entries(cfg.retryOnDisarm)) {
        if (!on || !before.byVehicle[id]?.armed || now.byVehicle[id]?.armed !== false) continue;
        cfg.setRetryOnDisarm(id, false);
        const draft = cfg.draft[id] ?? {};
        void configBackend()
          .writeParams(id, draft)
          .then(({ params }) => useConfigStore.getState().setParams(id, params, performance.now()));
      }
    });
  }
  const missions = missionBackend();
  await missions.onTransfer((t) => useMissionStore.getState().setTransfer(t));
  await missions.onMission((id, m) => {
    useMissionStore.getState().setMission(id, m);
    const d = useMissionStore.getState().drafts[id];
    if (d) useMissionStore.getState().setDraft({ ...d, uploaded: m.items });
    // A real vehicle's mission arrives after it is heard: Plan starts from it.
    else
      void missions
        .getDraft(id)
        .then((nd) => nd && useMissionStore.getState().setDraft(nd))
        .catch(() => undefined);
  });
  // Every window follows whether the map is detached (mini-map placeholder).
  await mapWindow.onChange((open) => usePayloadStore.getState().setMapWindowOpen(open));
  const video = videoBackend();
  const payload = usePayloadStore.getState();
  await video.onFeeds((f) => usePayloadStore.getState().setFeeds(f));
  await video.onCamera((c) => usePayloadStore.getState().setCamera(c));
  payload.setFeeds(await video.listFeeds());
  for (const v of vehicles) await loadVehicle(v);
  const first = vehicles[0];
  if (first) await useLayoutStore.getState().load(workspace, first.profile);
}
