import { useEffect, useRef } from 'react';
import type { WebsiteSettings } from '../types/cinema';

interface AdBannerProps {
  settings: WebsiteSettings;
  slotId?: string;
  placementLabel?: string;
}

export function AdBanner({
  settings,
  slotId,
  placementLabel = 'Advertisement',
}: AdBannerProps) {
  const pushedRef = useRef<string | null>(null);
  const clientId = settings.adsenseClientId.trim();
  const activeSlot = (slotId ?? settings.bannerSlotId).trim();

  // Only render a real AdSense unit when ads are enabled, client ID matches ca-pub-..., and a numeric AdSense slot ID is configured
  const isValidConfig =
    settings.adsEnabled &&
    /^ca-pub-\d{10,20}$/.test(clientId) &&
    /^\d{6,20}$/.test(activeSlot);

  useEffect(() => {
    if (!isValidConfig) return;

    // Ensure official AdSense script is never duplicated; index.html loads ca-pub-7019914801167413 once
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]',
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
      script.crossOrigin = 'anonymous';
      document.head.appendChild(script);
    }

    const pushKey = `${clientId}:${activeSlot}`;
    if (pushedRef.current === pushKey) return;
    pushedRef.current = pushKey;

    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
    } catch {
      // Ignore before Google AdSense domain/slot activation
    }
  }, [isValidConfig, clientId, activeSlot]);

  if (!isValidConfig) {
    return null;
  }

  return (
    <aside
      aria-label={placementLabel}
      className="mx-auto my-6 max-w-[1440px] px-4 sm:px-6 lg:px-10"
    >
      <div className="rounded-xl border border-white/10 bg-[#101014] p-3 text-center">
        <p className="mb-2 text-[11px] font-medium text-zinc-500">{placementLabel}</p>
        <ins
          className="adsbygoogle block"
          style={{ display: 'block' }}
          data-ad-client={clientId}
          data-ad-slot={activeSlot}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
}
