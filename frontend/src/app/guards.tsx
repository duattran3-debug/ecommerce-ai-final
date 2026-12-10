import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Spinner } from '@/components/QueryState';
import { useAuth } from '@/store/auth';
import type { Role } from '@/types/api';
import { roleHome } from './roleHome';

/** UI-level gate only: hiding routes never replaces the backend's RBAC (design 11.1). */
export function RequireRole({ roles }: { roles?: Role[] }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'booting') return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={roleHome(user.role)} replace />;
  return <Outlet />;
}

/** Login / register pages: signed-in users are sent to their own area. */
export function GuestOnly() {
  const { status, user } = useAuth();
  if (status === 'booting') return <Spinner />;
  return user ? <Navigate to={roleHome(user.role)} replace /> : <Outlet />;
}
