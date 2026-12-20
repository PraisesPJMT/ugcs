import { useEffect } from 'react';
import { useRoute } from './router';
import { KitchenSink } from '@/features/kitchen-sink/KitchenSink';
import { PayloadWindow } from '@/features/payload/PayloadWindow';
import { VideoWindow } from '@/features/payload/VideoWindow';
import { HoldDurationContext } from '@/ui/primitives';
import { useSettingsStore } from '@/state/settings';
import { MainWindow } from './MainWindow';
import { MapWindow } from '@/features/map/MapWindow';
import { startSettings } from './settingsFlow';

function Routed() {
  const route = useRoute();
  switch (route.kind) {
    case 'payload':
      return <PayloadWindow />;
    case 'video':
      return <VideoWindow key={route.feedId} feedId={route.feedId} />;
    case 'kitchen-sink':
      return <KitchenSink />;
    case 'map':
      return <MapWindow />;
    case 'main':
      return <MainWindow section={route.section} sub={route.sub} detail={route.detail} />;
  }
}

export function App() {
  const holdS = useSettingsStore((s) => s.settings.alerts.holdS);
  useEffect(() => {
    void startSettings();
  }, []);
  // The operator's hold duration applies to every hold-to-confirm (SET-03).
  return (
    <HoldDurationContext.Provider value={Math.round(holdS * 1000)}>
      <Routed />
    </HoldDurationContext.Provider>
  );
}
