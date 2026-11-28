import { Headphones, History, LayoutDashboard, Menu, Piano, Settings, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { cn } from "../../lib/cn";
import { STATUS_LABEL, useApiStatus } from "../../lib/useApiStatus";
import { useMediaQuery } from "../../lib/useMediaQuery";

const NAV = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/upload", label: "Upload a song", icon: Upload },
  { to: "/workspace", label: "Studio", icon: Piano },
  { to: "/history", label: "Your library", icon: History },
  { to: "/settings", label: "Settings", icon: Settings },
];

export default function AppShell() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const status = useApiStatus();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const drawer = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  // A closed mobile drawer is only moved off-screen, so make it inert: its links must not be reachable by keyboard.
  useEffect(() => {
    const el = drawer.current;
    if (!el) return;
    if (!isDesktop && !open) el.setAttribute("inert", "");
    else el.removeAttribute("inert");
  }, [isDesktop, open]);

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const online = status === "online";

  return (
    <div className="min-h-screen bg-bg text-fg lg:grid lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside
        ref={drawer}
        aria-label="Sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-[250px] border-r border-white/[.07] bg-surface px-5 py-7 transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="mb-10 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-brand-ink"><Headphones size={22} aria-hidden /></div>
          <div>
            <div className="font-grotesk text-xl font-bold tracking-tight">KeyChord<span className="text-brand"> AI</span></div>
            <div className="text-[10px] font-bold uppercase tracking-[.2em] text-mutedfg">Music intelligence</div>
          </div>
          <button ref={closeButton} className="ml-auto rounded-full p-1 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X aria-hidden /></button>
        </div>

        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.2em] text-mutedfg/70">Workspace</p>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition",
                  isActive ? "bg-brand/10 text-brand" : "text-mutedfg hover:bg-white/[.045] hover:text-fg",
                )
              }
            >
              <Icon size={19} strokeWidth={2} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="absolute inset-x-5 bottom-6 rounded-2xl border border-white/[.07] bg-white/[.035] p-4">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className={cn("h-2 w-2 rounded-full", online ? "bg-brand" : status === "checking" ? "bg-mutedfg" : "bg-amber-400")} aria-hidden />
            {online ? "Connected to KeyChord API" : `API: ${STATUS_LABEL[status]}`}
          </div>
        </div>
      </aside>

      {open && <button className="fixed inset-0 z-30 bg-black/70 lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation" />}

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-white/[.06] bg-bg/90 px-5 backdrop-blur-xl md:px-9">
          <button ref={menuButton} className="grid h-10 w-10 place-items-center rounded-full text-mutedfg hover:bg-white/5 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
            <Menu aria-hidden />
          </button>
          <div className="hidden text-sm text-mutedfg lg:block">Make every song easier to play.</div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-mutedfg sm:inline">API</span>
            <span
              className={cn(
                "rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wider",
                online ? "border-brand/25 bg-brand/10 text-brand" : "border-white/10 bg-white/5 text-mutedfg",
              )}
            >
              {STATUS_LABEL[status]}
            </span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1600px] p-5 pb-12 md:p-9 lg:p-10"><Outlet /></main>
      </div>
    </div>
  );
}
