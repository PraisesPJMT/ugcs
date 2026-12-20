import type { Param, VehicleSetup } from '@/services/types';
// One catalogue for both builds: the Rust simulator embeds the same file.
import catalogue from '../../../src-tauri/sim/params.json';

/**
 * Configuration of the simulated rotorcraft (CFG-01/02/05/07): an ArduCopter
 * 4.5 parameter subset with real names, units and options
 * (`src-tauri/sim/params.json`), the hardware facts that are not parameters,
 * and the GCS draft of pending edits. Mirrored in `src-tauri/src/config/`.
 */

/** Parameters of the simulated rotorcraft as stored on the vehicle. */
export function simulatedParams(): Param[] {
  return structuredClone(catalogue as Param[]);
}

/** Edits saved in the GCS but not yet written to the vehicle (Figma 54:404). */
export function simulatedDraft(): Record<string, number> {
  return { BATT_CAPACITY: 5200, BATT_CRT_VOLT: 20, BATT_FS_CRT_ACT: 1 };
}

export function simulatedSetup(vehicleId: string, now: number): VehicleSetup {
  return {
    vehicleId,
    autopilot: 'Pixhawk 6X',
    firmware: { name: 'ArduCopter', version: '4.5.7', channel: 'stable' },
    frameSizeMm: 650,
    sensors: [
      { id: 'accel', name: 'Accelerometers ×3', detail: 'calibrated 12 d ago', state: 'available' },
      { id: 'gyro', name: 'Gyros ×3', detail: 'healthy', state: 'available' },
      { id: 'compass', name: 'Compass ×2', detail: 'interference 41 %', state: 'degraded' },
      { id: 'baro', name: 'Barometer ×2', detail: 'healthy', state: 'available' },
      { id: 'gnss', name: 'GNSS ×2', detail: 'RTK fixed · blended', state: 'available' },
      { id: 'rangefinder', name: 'Rangefinder', detail: 'LightWare LW20', state: 'available' },
    ],
    monitors: ['INA · 22.9 V · 14.2 A', 'INA · 22.8 V · 13.9 A'],
    radio: '8 channels · CH3 throttle',
    peripherals: 'Camera, gimbal, rangefinder',
    accelCalibratedAt: now - 12 * 86_400_000,
    compassInterferencePct: 41,
    compassCalibrated: false,
    paramCount: 1024,
  };
}

/** Setup after a completed compass calibration. */
export function calibratedSetup(s: VehicleSetup): VehicleSetup {
  return {
    ...s,
    compassInterferencePct: 12,
    compassCalibrated: true,
    sensors: s.sensors.map((x) =>
      x.id === 'compass' ? { ...x, detail: 'calibrated just now', state: 'available' } : x,
    ),
  };
}
