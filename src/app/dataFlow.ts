import { vehicleBackend } from '@/services/vehicles';
import { videoBackend } from '@/services/video';
import { mapWindow } from '@/services/window';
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

let started = false;

/** Wires the backend's commands/events into the domain stores (once per window). */
export async function startDataFlow(workspace = 'operate'): Promise<void> {
  if (started) return;
  started = true;
  const b = vehicleBackend();
  await b.onTelemetry((t) => useTelemetryStore.getState().push(t));
  await b.onAlerts((a) => useAlertsStore.getState().setAlerts(a));
  const vehicles = await b.listVehicles();
  useVehiclesStore.getState().setVehicles(vehicles);
  useAlertsStore.getState().setAlerts(await b.listAlerts());
  useAlertsStore.getState().setEvents(await b.listEvents());
  if (workspace === 'operate') {
    const r = registryBackend();
    const vs = useVehiclesStore.getState();
    vs.setRecords(await r.listRecords());
    vs.setLinks(await r.listLinks());
    vs.setDiscovery(await r.listDiscovery());
    vs.setDevices(await r.listDevices());
    await configBackend().onCalibration((p) => useConfigStore.getState().setCalibration(p));
    // Parameters up front: failsafe state is needed outside Configure (DLG-08).
    for (const v of vehicles) {
      const cb = configBackend();
      const [params, draft, setup] = await Promise.all([
        cb.getParams(v.id),
        cb.getDraft(v.id),
        cb.getSetup(v.id),
      ]);
      useConfigStore.getState().setLoaded(v.id, params, draft, setup, performance.now());
    }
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
  for (const v of vehicles) {
    const m = await b.getMission(v.id);
    if (m) useMissionStore.getState().setMission(v.id, m);
    const d = await b.getDiveLog(v.id);
    if (d) useMissionStore.getState().setDiveLog(v.id, d);
    const c = await b.getChecklist(v.id);
    if (c) useMissionStore.getState().setChecklist(v.id, c);
  }
  const missions = missionBackend();
  await missions.onTransfer((t) => useMissionStore.getState().setTransfer(t));
  await missions.onMission((id, m) => {
    useMissionStore.getState().setMission(id, m);
    const d = useMissionStore.getState().drafts[id];
    if (d) useMissionStore.getState().setDraft({ ...d, uploaded: m.items });
  });
  for (const v of vehicles) {
    const d = await missions.getDraft(v.id).catch(() => null);
    if (d) useMissionStore.getState().setDraft(d);
  }
  // Every window follows whether the map is detached (mini-map placeholder).
  await mapWindow.onChange((open) => usePayloadStore.getState().setMapWindowOpen(open));
  const video = videoBackend();
  const payload = usePayloadStore.getState();
  await video.onFeeds((f) => usePayloadStore.getState().setFeeds(f));
  await video.onCamera((c) => usePayloadStore.getState().setCamera(c));
  payload.setFeeds(await video.listFeeds());
  for (const v of vehicles) {
    if (!v.capabilities.includes('camera')) continue;
    const cam = await video.getCamera(v.id).catch(() => null);
    if (cam) payload.setCamera(cam);
  }
  const first = vehicles[0];
  if (first) await useLayoutStore.getState().load(workspace, first.profile);
}
