import { navigate } from '@/app/router';
import { windowControls } from '@/services/window';
import { useInteractionStore } from '@/state/interaction';
import { useTelemetryStore } from '@/state/telemetry';
import { useVehiclesStore } from '@/state/vehicles';

const armedIds = () =>
  Object.values(useTelemetryStore.getState().byVehicle)
    .filter((t) => t?.armed)
    .map((t) => t?.vehicleId ?? '');

/**
 * Makes `id` the active vehicle. While the current vehicle is armed this asks
 * first (DLG-07): its controls move to the background.
 */
export function requestSelect(id: string, then?: () => void) {
  const current = useVehiclesStore.getState().selectedId;
  if (id === current) {
    then?.();
    return;
  }
  if (current && armedIds().includes(current)) {
    useInteractionStore.getState().set({ switchTo: id });
    pendingThen = then ?? null;
    return;
  }
  useVehiclesStore.getState().select(id);
  then?.();
}

let pendingThen: (() => void) | null = null;

/** Called by DLG-07 once the operator confirms the switch. */
export function confirmSwitch() {
  const { switchTo, set } = useInteractionStore.getState();
  if (switchTo) useVehiclesStore.getState().select(switchTo);
  set({ switchTo: null });
  pendingThen?.();
  pendingThen = null;
}

export function cancelSwitch() {
  useInteractionStore.getState().set({ switchTo: null });
  pendingThen = null;
}

/** Window close: asks first while any vehicle is armed (DLG-08). */
export function requestQuit() {
  if (armedIds().length) useInteractionStore.getState().set({ quitRequested: true });
  else void windowControls.close();
}

/** Opens a section of the main window (used by dialogs: "Open event log"). */
export const goTo = (path: string) => navigate(path);
