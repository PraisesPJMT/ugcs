import { useRoute } from './router';
import { KitchenSink } from '@/features/kitchen-sink/KitchenSink';
import { Placeholder } from './Placeholder';

export function App() {
  const route = useRoute();
  switch (route.kind) {
    case 'payload':
      return <Placeholder title="Payload window" id="WIN-01" />;
    case 'video':
      return <Placeholder title={`Video · ${route.feedId}`} id="WIN-03" video />;
    case 'kitchen-sink':
      return <KitchenSink />;
    case 'main':
      return <Placeholder title={`UGCS · ${route.section}`} id="OPS-01" />;
  }
}
