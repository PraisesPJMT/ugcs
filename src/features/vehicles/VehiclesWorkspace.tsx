import { useState } from 'react';
import { SectionList } from '@/ui/shell';
import { navigate } from '@/app/router';
import type { DiscoveredSystem, LinkInfo } from '@/services/types';
import { useVehiclesStore } from '@/state/vehicles';
import { DevicesPage } from './DevicesPage';
import { DiscoveryPanel } from './DiscoveryPanel';
import { FleetRoster } from './FleetRoster';
import { IdentifyWizard } from './IdentifyWizard';
import { LinkEditor } from './LinkEditor';
import { LinksPage } from './LinksPage';
import { vehiclesSection } from './model';
import styles from './Vehicles.module.css';

/**
 * Vehicles workspace: section list, the selected page and its right-hand
 * panel — Discovery (VEH-04) beside the roster and links, the device
 * inspector beside devices.
 */
export function VehiclesWorkspace({ sub }: { sub: string | undefined }) {
  const section = vehiclesSection(sub);
  const select = useVehiclesStore((s) => s.select);
  const discovery = useVehiclesStore((s) => s.discovery);
  // Link editor (VEH-03): null = new link; undefined = closed.
  const [editing, setEditing] = useState<LinkInfo | null | undefined>(undefined);
  const [identifying, setIdentifying] = useState<DiscoveredSystem | null>(null);
  const unidentified = discovery.find((s) => s.status === 'new');
  return (
    <div className={styles.workspace}>
      <SectionList
        title="Vehicles"
        value={section}
        onChange={(v) => navigate(v === 'roster' ? '/vehicles' : `/vehicles/${v}`)}
        sections={[
          { value: 'roster', label: 'Fleet roster' },
          { value: 'links', label: 'Links' },
          { value: 'discovery', label: 'Discovery' },
          {
            value: 'profiles',
            label: 'Vehicle profiles',
            disabled: true,
            reason: 'Vehicle profiles are created by identifying a vehicle in Discovery',
          },
          { value: 'devices', label: 'Devices' },
        ]}
      />
      {section === 'devices' ? (
        <DevicesPage />
      ) : (
        <>
          {section === 'roster' ? (
            <FleetRoster
              onOpen={(id) => {
                select(id);
                navigate('/operate');
              }}
              onConnect={() => navigate('/vehicles/links')}
              onAddVehicle={unidentified ? () => setIdentifying(unidentified) : undefined}
            />
          ) : (
            <LinksPage onEdit={setEditing} />
          )}
          <DiscoveryPanel focused={section === 'discovery'} onIdentify={setIdentifying} />
        </>
      )}
      {editing !== undefined && <LinkEditor link={editing} onClose={() => setEditing(undefined)} />}
      {identifying && <IdentifyWizard system={identifying} onClose={() => setIdentifying(null)} />}
    </div>
  );
}
