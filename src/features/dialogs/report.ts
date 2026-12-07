import type { ParamWriteResult } from '@/services/types';

export const line = (r: ParamWriteResult) =>
  `PARAM_SET ${r.name}=${r.value} → ${r.ok ? 'OK' : 'REJECTED'}`;

/** The write report as plain text (DLG-06 "Copy details"). */
export function writeReport(results: ParamWriteResult[]): string {
  return results
    .flatMap((r) =>
      r.ok
        ? [line(r)]
        : [line(r), `  reason: ${r.reason ?? 'unknown'}`, `  code: ${r.code ?? '—'}`],
    )
    .join('\n');
}
