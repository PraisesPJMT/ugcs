import { useEffect, useState } from 'react';
import { getSystemInfo } from '@/services/system';
import type { SystemInfo } from '@/services/types';

/** Version, codecs, storage and controllers of this computer. */
export function useSystemInfo() {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  useEffect(() => {
    void getSystemInfo().then(setInfo);
  }, []);
  return info;
}
