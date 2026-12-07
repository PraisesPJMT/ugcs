import { useRoute } from './router';
import { KitchenSink } from '@/features/kitchen-sink/KitchenSink';
import { PayloadWindow } from '@/features/payload/PayloadWindow';
import { VideoWindow } from '@/features/payload/VideoWindow';
import { MainWindow } from './MainWindow';

export function App() {
  const route = useRoute();
  switch (route.kind) {
    case 'payload':
      return <PayloadWindow />;
    case 'video':
      return <VideoWindow key={route.feedId} feedId={route.feedId} />;
    case 'kitchen-sink':
      return <KitchenSink />;
    case 'main':
      return <MainWindow section={route.section} sub={route.sub} detail={route.detail} />;
  }
}
