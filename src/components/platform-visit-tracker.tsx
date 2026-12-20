import { useEffect } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
/** Records actual visible visits, not token refreshes; server derives account and timestamp. */
export function PlatformVisitTracker() {
  const protectedPage = useRouterState({ select: s => s.matches.some(m => m.routeId === '/_authenticated') });
  useEffect(() => {
    if (!protectedPage) return;
    const touch = () => { if (document.visibilityState === 'visible') void supabase.rpc('record_platform_visit'); };
    touch();
    document.addEventListener('visibilitychange', touch);
    window.addEventListener('focus', touch);
    const timer = window.setInterval(touch, 5 * 60 * 1000);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', touch); window.removeEventListener('focus', touch); };
  }, [protectedPage]);
  return null;
}
