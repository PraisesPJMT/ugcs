import type { Telemetry, VehicleInfo } from '@/services/types';

/** "ArduCopter · AUTO · armed" */
export function switcherMeta(v: VehicleInfo, t: Telemetry | undefined): string {
  const fw = v.firmware.split(' ')[0] ?? v.firmware;
  if (!t) return `${fw} · no link`;
  if (t.link.state === 'lost') return `${fw} · link lost`;
  return `${fw} · ${t.modeShort} · ${t.armed ? 'armed' : 'disarmed'}`;
}
