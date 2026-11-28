import { Piano } from "lucide-react";
import { Link, Outlet } from "react-router-dom";

const LINKS = [["Dashboard", "/dashboard"], ["Upload", "/upload"], ["Workspace", "/workspace"], ["History", "/history"]];
const FOCUS = "focus-visible:ring-kc-lime focus-visible:ring-offset-kc-bg";

export default function MarketingLayout() {
  return (
    <div className="min-h-screen bg-kc-bg font-dmsans text-kc-text">
      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-6 py-6 md:px-[4.5vw]">
        <Link to="/" aria-label="KeyChord AI home" className={`flex items-center gap-3 rounded-full ${FOCUS}`}>
          <span className="grid h-10 w-10 place-items-center rounded-full bg-kc-lime text-kc-bg"><Piano className="h-5 w-5" aria-hidden /></span>
          <span className="font-grotesk text-lg font-bold tracking-tight">KeyChord <span className="text-kc-dim">AI</span></span>
        </Link>
        <nav aria-label="Main" className="hidden gap-8 sm:flex">
          {LINKS.map(([l, to]) => (
            <Link key={to} to={to} className={`rounded text-sm text-kc-dim transition-colors hover:text-kc-lime ${FOCUS}`}>{l}</Link>
          ))}
        </nav>
        <Link to="/dashboard" className={`rounded-full bg-kc-lime px-5 py-2 text-sm font-bold text-kc-bg sm:hidden ${FOCUS}`}>Open app</Link>
      </header>
      <Outlet />
      <footer className="border-t border-kc-line bg-kc-bg px-6 py-8 md:px-[4.5vw]">
        <p className="max-w-3xl text-sm text-kc-dim">Chord detection is an estimate, not a perfect transcription. Only upload audio you have the right to use.</p>
      </footer>
    </div>
  );
}
