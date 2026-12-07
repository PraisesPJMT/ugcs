import { useRoute } from './router';
import { Placeholder } from './Placeholder';

export function App() {
  const route = useRoute();
  switch (route.kind) {
    case 'payload':
      return <Placeholder title="Payload window" id="WIN-01" />;
    case 'video':
      return <Placeholder title={`Video · ${route.feedId}`} id="WIN-03" video />;
    case 'kitchen-sink':
      return <Placeholder title="Kitchen sink" id="Stage 2" />;
    case 'main':
      return <Placeholder title={`UGCS · ${route.section}`} id="OPS-01" />;
  }
}
