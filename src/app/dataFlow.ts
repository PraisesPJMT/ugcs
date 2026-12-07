import { vehicleBackend } from '@/services/vehicles';
import { videoBackend } from '@/services/video';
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
