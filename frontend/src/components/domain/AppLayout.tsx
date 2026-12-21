import {
  ArrowLeftRight,
  BellRing,
  FileUp,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  PiggyBank,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';

import { useSession } from '../../features/auth/sessionContext';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';
import { useToast } from '../ui/toastContext';
import { JevStatusBanner } from './JevStatusBanner';
import { Logo } from './Logo';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the phone tab bar (at most five); the rest live in the top bar. */
  mobile: boolean;
}

/** Entries are added with the phase that builds each screen (§8.1, §11). */
const NAV: NavItem[] = [
  { to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard, mobile: true },
  { to: '/app/transactions', label: 'Transactions', icon: ArrowLeftRight, mobile: true },
  { to: '/app/budgets', label: 'Budgets', icon: PiggyBank, mobile: true },
  { to: '/app/reminders', label: 'Reminders', icon: BellRing, mobile: true },
  { to: '/app/uploads', label: 'Uploads', icon: FileUp, mobile: true },
  { to: '/app/settings', label: 'Settings', icon: Settings, mobile: false },
  { to: '/app/privacy', label: 'Privacy', icon: ShieldCheck, mobile: false },
];

/**
 * App shell. Desktop/tablet (md+): navy sidebar (§8.1). Phones: a compact top
 * bar and a bottom tab bar within thumb reach. Both render the same NAV.
 */
export function AppLayout() {
  const { me, signOut } = useSession();
  const toast = useToast();
  const [signingOut, setSigningOut] = useState(false);

  const onSignOut = () => {
    setSigningOut(true);
    void signOut()
      .then(() => toast({ tone: 'success', title: 'Signed out', body: 'See you soon.' }))
      .finally(() => setSigningOut(false));
  };

  return (
    <div className="min-h-screen bg-kavo-bg md:flex">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-kavo-navy px-3 py-6 md:flex">
        <div className="px-3">
          <Logo tone="light" />
        </div>
        <nav aria-label="Main" className="mt-10 flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-semibold transition-colors',
                  isActive
                    ? 'bg-white text-kavo-navy'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white',
                )
              }
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/10 px-3 pt-4">
          <p className="truncate text-sm text-slate-300" title={me?.email}>
            {me?.email}
          </p>
          <button
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
            className="mt-2 flex items-center gap-2 rounded-full text-sm font-semibold text-white hover:underline disabled:opacity-60"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-kavo-border bg-white/90 px-4 py-3 backdrop-blur md:hidden">
          <Logo />
          <div className="flex items-center gap-1">
            <Link
              to="/app/settings"
              aria-label="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-full text-kavo-navy hover:bg-kavo-bg"
            >
              <Settings aria-hidden="true" className="h-5 w-5" />
            </Link>
            <Link
              to="/app/privacy"
              aria-label="Privacy"
              className="flex h-10 w-10 items-center justify-center rounded-full text-kavo-navy hover:bg-kavo-bg"
            >
              <ShieldCheck aria-hidden="true" className="h-5 w-5" />
            </Link>
            <Button variant="secondary" loading={signingOut} onClick={onSignOut}>
              Sign out
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:px-10 md:pb-10 md:pt-10">
          <JevStatusBanner />
          <Outlet />
        </main>

        <nav
          aria-label="Main (mobile)"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-kavo-border bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {NAV.filter((item) => item.mobile).map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex min-w-0 flex-1 flex-col items-center gap-0.5 px-0.5 py-2 text-[12px] font-semibold leading-4',
                  isActive ? 'text-kavo-emerald-ink' : 'text-kavo-gray',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                      isActive && 'bg-kavo-emerald-tint',
                    )}
                  >
                    <Icon aria-hidden="true" className="h-5 w-5" />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
