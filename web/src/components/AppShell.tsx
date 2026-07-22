import { Outlet } from 'react-router-dom';
import { BottomTabBar } from './BottomTabBar';

// The mobile-first frame: a centered max-w-md column on desktop, a persistent
// bottom tab bar, and space reserved so content never hides behind it.
export function AppShell() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-bg">
      <main className="flex-1 px-4 pb-28 pt-5">
        <Outlet />
      </main>
      <BottomTabBar />
    </div>
  );
}
