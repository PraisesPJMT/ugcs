import type { ReactNode } from 'react';
import styles from './KitchenSink.module.css';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className="ugcs-type-title-section">{title}</h2>
      {children}
    </section>
  );
}
