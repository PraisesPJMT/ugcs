import { useEffect } from 'react';
import { configBackend } from '@/services/config';
import { useConfigStore } from '@/state/config';

/** Reads the vehicle's parameters, GCS draft and setup once per vehicle. */
export function useConfig(vehicleId: string | undefined) {
  const loaded = useConfigStore((s) => (vehicleId ? vehicleId in s.params : false));
  useEffect(() => {
    if (!vehicleId || loaded) return;
    const b = configBackend();
    void Promise.all([b.getParams(vehicleId), b.getDraft(vehicleId), b.getSetup(vehicleId)]).then(
      ([params, draft, setup]) =>
        useConfigStore.getState().setLoaded(vehicleId, params, draft, setup, performance.now()),
    );
  }, [vehicleId, loaded]);
  return {
    loaded,
    params: useConfigStore((s) => (vehicleId ? s.params[vehicleId] : undefined)),
    draft: useConfigStore((s) => (vehicleId ? s.draft[vehicleId] : undefined)),
    setup: useConfigStore((s) => (vehicleId ? s.setup[vehicleId] : undefined)),
  };
}

/** Keeps the GCS draft saved as it changes (pending edits survive a restart). */
export function saveDraft(vehicleId: string) {
  const d = useConfigStore.getState().draft[vehicleId] ?? {};
  void configBackend().saveDraft(vehicleId, d);
}
