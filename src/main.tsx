import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/ui/tokens/base.css';
import { App } from '@/app/App';
import { applyDensity, applyTheme } from '@/ui/tokens/theme';

// Test/dev overrides: ?theme=dark&density=comfortable (settings persist these in-app).
const q = new URLSearchParams(window.location.search);
const theme = q.get('theme');
if (theme === 'dark' || theme === 'light') applyTheme(theme);
const density = q.get('density');
if (density === 'compact' || density === 'comfortable') applyDensity(density);

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
