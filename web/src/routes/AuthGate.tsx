import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useMe } from '../api/hooks';
import { ErrorState, Splash } from '../components/StateViews';

// Gate for every authenticated route. Resolves the session via GET /me:
//   - 401 → /login
//   - signed in but not onboarded → /onboarding
//   - `?landing=chat` (from an AUTO_LOGIN reminder link) → /chat
export function AuthGate() {
  const location = useLocation();
  const [params] = useSearchParams();
  const me = useMe();

  if (me.isPending) {
    return <Splash />;
  }

  if (me.isError) {
    if (me.error instanceof ApiError && me.error.isUnauthorized) {
      return <Navigate to="/login" replace />;
    }
    return (
      <div className="flex min-h-screen items-center justify-center">
        <ErrorState onRetry={() => void me.refetch()} />
      </div>
    );
  }

  const { onboarded } = me.data;
  const path = location.pathname;

  if (!onboarded && path !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }
  if (onboarded && path === '/onboarding') {
    return <Navigate to="/" replace />;
  }
  if (onboarded && path === '/' && params.get('landing') === 'chat') {
    return <Navigate to="/chat" replace />;
  }

  return <Outlet />;
}
