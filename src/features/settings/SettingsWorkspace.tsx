import { useState } from 'react';
import { SectionList } from '@/ui/shell';
import { SearchField } from '@/ui/primitives';
import { navigate } from '@/app/router';
import { DataPage, InputPage, PrivacyPage } from './DataPages';
import { AlertsPage, GeneralPage, UnitsPage } from './GeneralPages';
import { ConnectionPage, MapsPage, VideoPage, WindowsPage } from './SystemPages';
import { searchSections, settingsSection, type SettingsSection } from './model';
import styles from './Settings.module.css';

const PAGES: Record<SettingsSection, () => React.ReactNode> = {
  general: GeneralPage,
  units: UnitsPage,
  alerts: AlertsPage,
  windows: WindowsPage,
  connection: ConnectionPage,
  maps: MapsPage,
  video: VideoPage,
  input: InputPage,
  privacy: PrivacyPage,
  data: DataPage,
};

/** Settings workspace (SET-01…10): searchable section list and the page. */
export function SettingsWorkspace({ sub }: { sub: string | undefined }) {
  const section = settingsSection(sub);
  const [q, setQ] = useState('');
  const sections = searchSections(q);
  const open = (v: SettingsSection) => navigate(v === 'general' ? '/settings' : `/settings/${v}`);
  const Page = PAGES[section];
  return (
    <div className={styles.workspace}>
      <SectionList
        title="Settings"
        width={260}
        value={section}
        onChange={open}
        header={
          <div
            onKeyDown={(e) => {
              const first = sections[0];
              if (e.key === 'Enter' && first) open(first.value);
            }}
          >
            <SearchField
              label="Search settings"
              placeholder="Search settings"
              shortcut="Ctrl ,"
              value={q}
              onChange={setQ}
            />
          </div>
        }
        sections={sections.map((s) => ({ value: s.value, label: s.label }))}
      />
      <Page />
    </div>
  );
}
