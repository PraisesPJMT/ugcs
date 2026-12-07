import { useEffect, useState } from 'react';
import { ping } from '@/services/system';
import { applyTheme, type Theme } from '@/ui/tokens/theme';
import styles from './Placeholder.module.css';

/** Stage 1 scaffold screen; replaced screen by screen from Stage 4 on. */
export function Placeholder({ title, id, video }: { title: string; id: string; video?: boolean }) {
  const [backend, setBackend] = useState('checking…');
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => {
    ping().then(setBackend, () => setBackend('not connected (web build)'));
  }, []);

  return (
    <main className={video ? `${styles.root} ${styles.video}` : styles.root}>
      <h1 className={styles.title}>{title}</h1>
      <dl className={styles.facts}>
        <dt>Screen</dt>
        <dd>{id}</dd>
        <dt>Backend</dt>
        <dd data-testid="backend">{backend}</dd>
      </dl>
      <button
        type="button"
        className={styles.button}
        onClick={() => {
          const next = theme === 'light' ? 'dark' : 'light';
          setTheme(next);
          applyTheme(next);
        }}
      >
        Theme: {theme}
      </button>
    </main>
  );
}
