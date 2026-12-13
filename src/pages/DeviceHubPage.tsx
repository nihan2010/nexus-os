import { useEffect, useState } from 'react';
import { Smartphone, Wifi, HardDrive, Battery, Monitor } from 'lucide-react';
import { formatBytes } from '@/lib/utils';
import { Badge, Card } from '@/components/ui/Primitives';

interface DeviceTelemetry {
  userAgent: string;
  platform: string;
  screen: string;
  online: boolean;
  storageUsage: string;
  storageQuota: string;
  networkType: string;
  downlink: string;
  batteryLevel: string;
  batteryCharging: string;
}

export function DeviceHubPage() {
  const [info, setInfo] = useState<DeviceTelemetry>({
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Unavailable',
    platform: typeof navigator !== 'undefined' ? navigator.platform || 'Unavailable' : 'Unavailable',
    screen: typeof window !== 'undefined' ? `${window.screen.width} × ${window.screen.height} (${window.devicePixelRatio}x)` : 'Unavailable',
    online: typeof navigator !== 'undefined' ? navigator.onLine : false,
    storageUsage: 'Checking...',
    storageQuota: 'Checking...',
    networkType: 'Unavailable',
    downlink: 'Unavailable',
    batteryLevel: 'Unavailable',
    batteryCharging: 'Unavailable',
  });

  useEffect(() => {
    const load = async () => {
      let storageUsage = 'Unavailable';
      let storageQuota = 'Unavailable';
      if (navigator.storage?.estimate) {
        try {
          const est = await navigator.storage.estimate();
          storageUsage = est.usage !== undefined ? formatBytes(est.usage) : 'Unavailable';
          storageQuota = est.quota !== undefined ? formatBytes(est.quota) : 'Unavailable';
        } catch {
          // unsupported
        }
      }

      const navAny = navigator as Navigator & {
        connection?: { effectiveType?: string; downlink?: number };
        getBattery?: () => Promise<{ level: number; charging: boolean }>;
      };

      const networkType = navAny.connection?.effectiveType || 'Unavailable (API unsupported)';
      const downlink = navAny.connection?.downlink !== undefined ? `${navAny.connection.downlink} Mbps` : 'Unavailable';

      let batteryLevel = 'Unavailable (API unsupported)';
      let batteryCharging = 'Unavailable';
      if (typeof navAny.getBattery === 'function') {
        try {
          const bat = await navAny.getBattery();
          batteryLevel = `${Math.round(bat.level * 100)}%`;
          batteryCharging = bat.charging ? 'Charging' : 'On Battery';
        } catch {
          // blocked or unsupported
        }
      }

      setInfo((prev) => ({
        ...prev,
        storageUsage,
        storageQuota,
        networkType,
        downlink,
        batteryLevel,
        batteryCharging,
      }));
    };
    void load();
  }, []);

  return (
    <div className="space-y-6">
      <p className="text-xs text-[var(--nx-text-muted)]">
        Honest browser-reported device telemetry. Unsupported hardware APIs are explicitly marked Unavailable.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="h-4 w-4 text-[#A855F7]" /> System & Browser
          </div>
          <div className="text-xs text-[var(--nx-text-muted)]">Platform: <span className="text-[var(--nx-text)]">{info.platform}</span></div>
          <div className="text-xs text-[var(--nx-text-muted)] break-all">UA: {info.userAgent}</div>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Monitor className="h-4 w-4 text-[#A855F7]" /> Display
          </div>
          <div className="text-sm font-semibold">{info.screen}</div>
          <div className="text-xs text-[var(--nx-text-muted)]">
            Viewport: {typeof window !== 'undefined' ? `${window.innerWidth} × ${window.innerHeight}` : '—'}
          </div>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Wifi className="h-4 w-4 text-[#A855F7]" /> Network
          </div>
          <div>
            <Badge variant={info.online ? 'success' : 'danger'}>{info.online ? 'Online' : 'Offline'}</Badge>
          </div>
          <div className="text-xs text-[var(--nx-text-muted)]">Effective Type: {info.networkType}</div>
          <div className="text-xs text-[var(--nx-text-muted)]">Downlink: {info.downlink}</div>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <HardDrive className="h-4 w-4 text-[#A855F7]" /> Local Cache Storage
          </div>
          <div className="text-xs text-[var(--nx-text-muted)]">Used: <span className="text-[var(--nx-text)] font-semibold">{info.storageUsage}</span></div>
          <div className="text-xs text-[var(--nx-text-muted)]">Quota: <span className="text-[var(--nx-text)] font-semibold">{info.storageQuota}</span></div>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Battery className="h-4 w-4 text-[#A855F7]" /> Battery Status
          </div>
          <div className="text-sm font-semibold">{info.batteryLevel}</div>
          <div className="text-xs text-[var(--nx-text-muted)]">{info.batteryCharging}</div>
        </Card>
      </div>
    </div>
  );
}
