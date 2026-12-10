import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Toaster } from '@/components/Toaster';
import { useRealtime } from '@/hooks/useRealtime';
import { useAuth } from '@/store/auth';

/** Session bootstrap + realtime wiring live once, above every route. */
export function Root() {
  const bootstrap = useAuth((s) => s.bootstrap);
  useEffect(() => { void bootstrap(); }, [bootstrap]);
  useRealtime();
  return (
    <>
      <Outlet />
      <Toaster />
    </>
  );
}
