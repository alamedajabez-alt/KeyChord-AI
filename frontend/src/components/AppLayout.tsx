import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AudioWaveform,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  Settings,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/upload', label: 'Upload Song', icon: Upload },
  { to: '/studio', label: 'Music Studio', icon: AudioWaveform },
  { to: '/library', label: 'Your Library', icon: Library },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { connectionStatus } = useSettings();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setMobileOpen(false);
    await logout();
    navigate('/login', { replace: true });
  }

  const isStudio = location.pathname.startsWith('/studio');

  const connectionBadge = (
    <div
      role="status"
      className="flex items-center justify-between gap-2 rounded-lg border border-[#252F28] bg-[#151C17] px-3 py-2.5 text-xs"
    >
      <span className="flex items-center gap-2 min-w-0">
        {connectionStatus === 'connected' ? (
          <Wifi className="h-3.5 w-3.5 text-[#B7F34A] shrink-0" />
        ) : connectionStatus === 'checking' ? (
          <Activity className="h-3.5 w-3.5 text-[#8A9690] shrink-0" />
        ) : (
          <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        )}
        <span className="truncate font-medium text-[#F4F7F2]">
          {connectionStatus === 'connected'
            ? 'Studio API Ready'
            : connectionStatus === 'checking'
            ? 'Checking API'
            : 'API Disconnected'}
        </span>
      </span>
    </div>
  );

  const accountBlock = user && (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#252F28] bg-[#151C17] px-3 py-2.5">
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-[#F4F7F2]">{user.name}</span>
        <span className="block truncate text-[11px] text-[#8A9690]">{user.email}</span>
      </span>
      <button
        type="button"
        onClick={() => void handleSignOut()}
        disabled={signingOut}
        aria-label="Sign out"
        title="Sign out"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#252F28] bg-[#101511] text-[#8A9690] transition-colors hover:border-[#36453A] hover:text-[#F4F7F2] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A]"
      >
        <LogOut className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  const navLinks = (
    <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => {
              const active =
                isActive || (item.to === '/studio' && location.pathname.startsWith('/studio'));
              return `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] ${
                active
                  ? 'bg-[#151C17] text-[#B7F34A] border border-[#252F28]'
                  : 'text-[#8A9690] border border-transparent hover:text-[#F4F7F2] hover:bg-[#151C17]/60'
              }`;
            }}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#0A0D0B] text-[#F4F7F2] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[244px] lg:shrink-0 lg:flex-col lg:justify-between border-r border-[#252F28] bg-[#101511] p-4 sticky top-0 h-screen">
        <div className="space-y-6">
          <div className="flex items-center justify-between px-1 pt-1">
            <Link
              to="/"
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] rounded-md"
            >
              <BrandMark />
            </Link>
          </div>
          {navLinks}
        </div>

        <div className="space-y-3 pt-4 border-t border-[#252F28]">
          {accountBlock}
          {connectionBadge}
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden sticky top-0 z-40 flex items-center justify-between border-b border-[#252F28] bg-[#101511] px-4 py-3">
        <Link
          to="/"
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] rounded-md"
        >
          <BrandMark />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/upload"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7F34A] px-3 py-1.5 text-xs font-semibold text-[#0A0D0B] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#252F28] bg-[#151C17] text-[#F4F7F2] hover:border-[#36453A]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Slide-Down Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/70" onClick={() => setMobileOpen(false)}>
          <div
            className="w-72 max-w-[85vw] h-full bg-[#101511] border-r border-[#252F28] p-4 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <Link to="/" onClick={() => setMobileOpen(false)}>
                  <BrandMark />
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#252F28] bg-[#151C17] text-[#F4F7F2]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {navLinks}
            </div>
            <div className="space-y-3 pt-4 border-t border-[#252F28]">
              {accountBlock}
              {connectionBadge}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0">
        <div className={isStudio ? 'mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6' : 'mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8'}>
          {children}
        </div>
      </main>
    </div>
  );
}
