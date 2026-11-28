import { Badge } from "../components/ui/Badge";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { API_BASE } from "../lib/api";
import { cn } from "../lib/cn";
import { STATUS_LABEL, useApiStatus, type ApiStatus } from "../lib/useApiStatus";
import { useSettings } from "../lib/useSettings";

const TONE: Record<ApiStatus, "ok" | "warn" | "bad" | "neutral"> = { online: "ok", degraded: "warn", offline: "bad", checking: "neutral" };

export default function Settings() {
  const { settings, update } = useSettings();
  const status = useApiStatus();

  return (
    <div className="rise">
      <PageHeader title="Settings" description="Tune the way KeyChord displays your music." />
      <div className="grid max-w-4xl gap-5">
        <Card className="p-6 md:p-8">
          <p className="label !text-brand">Preferences</p>
          <h2 className="mt-2 text-2xl">Chord notation</h2>
          <p className="mb-6 mt-1 text-sm text-mutedfg">Choose how accidentals are written, for example on the piano keys.</p>
          <fieldset>
            <legend className="mb-3 text-xs font-bold uppercase tracking-wider text-mutedfg">Accidentals</legend>
            <div className="flex flex-wrap gap-3">
              {(["sharps", "flats"] as const).map((v) => (
                <label
                  key={v}
                  className={cn(
                    "flex h-12 cursor-pointer items-center gap-3 rounded-xl border px-5 text-sm font-semibold transition",
                    settings.accidentals === v ? "border-brand/40 bg-brand/10 text-brand" : "border-white/10 bg-white/[.025] text-mutedfg hover:bg-white/[.06]",
                  )}
                >
                  <input type="radio" name="acc" className="accent-brand" checked={settings.accidentals === v} onChange={() => update({ accidentals: v })} />
                  {v === "sharps" ? "Sharps (C♯)" : "Flats (D♭)"}
                </label>
              ))}
            </div>
          </fieldset>
        </Card>

        <Card className="p-6 md:p-8">
          <p className="label !text-brand">System</p>
          <h2 className="mb-5 mt-2 text-2xl">Connection</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-white/[.035] p-4">
              <p className="label">API endpoint</p>
              <p className="mt-2 break-all text-sm font-semibold">{API_BASE}</p>
            </div>
            <div className="rounded-xl bg-white/[.035] p-4">
              <p className="label">Service status</p>
              <div className="mt-2"><Badge tone={TONE[status]}>{STATUS_LABEL[status]}</Badge></div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
