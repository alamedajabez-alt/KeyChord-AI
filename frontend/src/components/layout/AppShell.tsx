import { Headphones, History, LayoutDashboard, Menu, Piano, Settings, Upload, X, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { cn } from "../../lib/cn";
import { STATUS_LABEL, useApiStatus } from "../../lib/useApiStatus";
import { useMediaQuery } from "../../lib/useMediaQuery";

const NAV = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/upload", label: "Import audio", icon: Upload },
  { to: "/workspace", label: "Studio", icon: Piano },
  { to: "/history", label: "Library", icon: History },
  { to: "/settings", label: "Preferences", icon: Settings },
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
  useEffect(() => { const el = drawer.current; if (!el) return; if (!isDesktop && !open) el.setAttribute("inert", ""); else el.removeAttribute("inert"); }, [isDesktop, open]);
  useEffect(() => { if (!open) return; closeButton.current?.focus(); const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); menuButton.current?.focus(); } }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [open]);
  const online = status === "online";

  return <div className="app-frame min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
    <aside ref={drawer} aria-label="Sidebar" className={cn("app-sidebar fixed inset-y-0 left-0 z-40 w-[248px] px-5 py-6 transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
      <div className="mb-9 flex items-center gap-3 px-1"><div className="brand-mark grid h-10 w-10 place-items-center rounded-xl"><Headphones size={20}/></div><div><div className="font-grotesk text-lg font-bold tracking-tight">KeyChord<span className="text-brand"> AI</span></div><div className="text-[10px] font-semibold uppercase tracking-[.16em] text-mutedfg">Music workspace</div></div><button ref={closeButton} className="ml-auto rounded-lg p-1 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X/></button></div>
      <p className="sidebar-label mb-2 px-3">Workspace</p><nav aria-label="Main" className="flex flex-col gap-1">{NAV.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => cn("nav-item flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition", isActive ? "active" : "text-mutedfg hover:text-fg")}><Icon size={18} strokeWidth={1.9}/>{label}<ChevronRight className="nav-chevron ml-auto" size={14}/></NavLink>)}</nav>
      <div className="sidebar-bottom absolute inset-x-5 bottom-6 rounded-2xl p-4"><div className="mb-2 flex items-center gap-2 text-xs font-semibold"><span className={cn("h-2 w-2 rounded-full", online ? "bg-brand" : status === "checking" ? "bg-mutedfg" : "bg-amber-400")} />{online ? "System operational" : `API ${STATUS_LABEL[status]}`}</div><p className="text-[11px] leading-5 text-mutedfg">Your music workspace is ready whenever inspiration strikes.</p></div>
    </aside>
    {open && <button className="fixed inset-0 z-30 bg-black/70 lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation"/>}
    <div className="min-w-0"><header className="app-header sticky top-0 z-20 flex h-[70px] items-center justify-between px-5 md:px-8"><div className="flex items-center gap-3"><button ref={menuButton} className="grid h-9 w-9 place-items-center rounded-lg text-mutedfg hover:bg-white/5 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}><Menu/></button><div className="hidden text-sm text-mutedfg lg:block">Make every song easier to play.</div><div className="text-sm text-mutedfg lg:hidden">KeyChord AI</div></div><div className="flex items-center gap-3"><span className="hidden text-xs text-mutedfg sm:inline">Backend</span><span className={cn("status-pill rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wider", online ? "online" : "offline")}>{STATUS_LABEL[status]}</span><div className="profile-dot" aria-label="Workspace profile">K</div></div></header><main className="app-main mx-auto w-full max-w-[1500px] p-5 pb-12 md:p-8 lg:p-9"><Outlet/></main></div>
  </div>;
}
