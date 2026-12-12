import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';

/**
 * Route guard for everything that shows a user's songs. Signed-out visitors go to /login and come back afterwards.
 * (This is a convenience: the backend independently rejects every request that lacks a valid session.)
 */
export function RequireAuth() {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0D0B] text-[#8A9690]" role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-4">
          <BrandMark />
          <p className="text-sm">Checking your session…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  // Keyed by account id: if the signed-in account ever changes, every page below is torn down and rebuilt,
  // so no list, player or analysis from the previous account can linger in memory.
  return <Outlet key={user.id} />;
}
