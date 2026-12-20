import { ArmedIndicator, ConnectionIndicator, ModeBadge } from '@/ui/primitives';
import { VehicleSelector } from '@/ui/shell';
import type { VehicleIconName } from '@/ui/icons';
import type { Telemetry, VehicleInfo } from '@/services/types';

/** Shell parts shared by the main and payload windows (title bar status, status bar). */

/** Title-bar link, mode and armed state; unknown while the link is lost (DLG-03). */
export function LinkStatus({ t }: { t: Telemetry }) {
  const lost = t.link.state === 'lost';
  return (
    <ConnectionIndicator
      state={lost ? 'lost' : t.link.state}
      link={lost ? `${t.link.transport} · lost ${Math.round(t.link.lostForS)} s` : t.link.transport}
      latencyMs={t.link.latencyMs}
      {...(lost ? { lostForS: t.link.lostForS } : {})}
    />
  );
}

export function ModeStatus({ t }: { t: Telemetry }) {
  const lost = t.link.state === 'lost';
  return <ModeBadge mode={lost ? 'MODE —' : t.mode} state={lost ? 'unknown' : 'engaged'} />;
}

export function ArmedStatus({ t }: { t: Telemetry }) {
  const lost = t.link.state === 'lost';
  return <ArmedIndicator state={lost ? 'unknown' : t.armed ? 'armed' : 'disarmed'} />;
}

export function VehicleChip({
  v,
  t,
  open,
  onToggle,
}: {
  v: VehicleInfo;
  t: Telemetry | undefined;
  open: boolean;
  onToggle: () => void;
}) {
  const lost = t?.link.state === 'lost';
  return (
    <VehicleSelector
      name={v.name}
      meta={v.description}
      category={v.category as VehicleIconName}
      status={!t ? 'unknown' : lost ? 'critical' : 'nominal'}
      connected={!!t && !lost}
      open={open}
      onToggle={onToggle}
    />
  );
}
