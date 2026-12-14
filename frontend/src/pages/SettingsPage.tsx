import { useState } from 'react';
import { CheckCircle2, RefreshCw, Server, SlidersHorizontal, Wifi, WifiOff } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import type { AccidentalPreference, NotationStyle } from '../types/music';

export function SettingsPage() {
  const {
    settings,
    connectionStatus,
    lastCheckedAt,
    updateSettings,
    recheckConnection,
    setAccidentalPreference,
    setNotationStyle,
  } = useSettings();

  const [endpointInput, setEndpointInput] = useState(settings.apiBaseUrl);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSaveEndpoint = async () => {
    const cleaned = endpointInput.trim().replace(/\/+$/, '');
    updateSettings({ apiBaseUrl: cleaned });
    await recheckConnection(cleaned);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleResetEndpoint = async () => {
    setEndpointInput('');
    updateSettings({ apiBaseUrl: '' });
    await recheckConnection('');
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const activeEndpointDisplay = settings.apiBaseUrl
    ? `${settings.apiBaseUrl}/api`
    : `${window.location.origin}/api`;

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1.5 border-b border-[#252F28] pb-6">
        <p className="text-xs font-medium text-[#B7F34A]">Preferences &amp; Backend</p>
        <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F2]">
          Settings
        </h1>
        <p className="text-sm text-[#8A9690]">
          Configure chord accidental notation and inspect the connected analysis API.
        </p>
      </div>

      {/* Chord Notation & Accidentals */}
      <section className="rounded-2xl border border-[#252F28] bg-[#151C17] p-6 space-y-6">
        <div className="flex items-center gap-3">
          <SlidersHorizontal className="h-5 w-5 text-[#B7F34A]" />
          <div>
            <h2 className="font-[var(--font-display)] text-lg font-bold text-[#F4F7F2]">
              Chord Notation Preferences
            </h2>
            <p className="text-xs text-[#8A9690]">
              Applies immediately across the chord timeline, detected chord inspector, transcribed notes, and piano keyboard.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-medium text-[#8A9690]">Sharps and Flats Display</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { value: 'auto', label: 'Key Signature Auto', desc: 'Preserve harmonic spelling from analysis' },
                { value: 'sharps', label: 'Prefer Sharps (#)', desc: 'Display C#, D#, F#, G#, A#' },
                { value: 'flats', label: 'Prefer Flats (b)', desc: 'Display Db, Eb, Gb, Ab, Bb' },
              ] as Array<{ value: AccidentalPreference; label: string; desc: string }>
            ).map((opt) => {
              const active = settings.accidentalPreference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setAccidentalPreference(opt.value)}
                  className={`text-left rounded-xl border p-4 transition-colors ${
                    active
                      ? 'border-[#B7F34A] bg-[#0A0D0B]'
                      : 'border-[#252F28] bg-[#101511] hover:border-[#36453A]'
                  }`}
                >
                  <p className={`text-sm font-semibold ${active ? 'text-[#B7F34A]' : 'text-[#F4F7F2]'}`}>
                    {opt.label}
                  </p>
                  <p className="mt-1 text-xs text-[#8A9690]">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-[#252F28]">
          <p className="text-xs font-medium text-[#8A9690]">Chord Symbol Detail</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                { value: 'standard', label: 'Standard Lead Sheet', desc: 'Compact symbols (Dm9, G13, Cmaj9)' },
                { value: 'explicit', label: 'Show Quality & Inversion', desc: 'Include full quality labels in studio inspector' },
              ] as Array<{ value: NotationStyle; label: string; desc: string }>
            ).map((opt) => {
              const active = settings.notationStyle === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setNotationStyle(opt.value)}
                  className={`text-left rounded-xl border p-4 transition-colors ${
                    active
                      ? 'border-[#B7F34A] bg-[#0A0D0B]'
                      : 'border-[#252F28] bg-[#101511] hover:border-[#36453A]'
                  }`}
                >
                  <p className={`text-sm font-semibold ${active ? 'text-[#B7F34A]' : 'text-[#F4F7F2]'}`}>
                    {opt.label}
                  </p>
                  <p className="mt-1 text-xs text-[#8A9690]">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* API Connection & Endpoint Info */}
      <section className="rounded-2xl border border-[#252F28] bg-[#151C17] p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Server className="h-5 w-5 text-[#B7F34A]" />
            <div>
              <h2 className="font-[var(--font-display)] text-lg font-bold text-[#F4F7F2]">
                API Connection &amp; Endpoints
              </h2>
              <p className="text-xs text-[#8A9690]">
                Connected to the built-in studio server or a custom FastAPI backend URL.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void recheckConnection()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#252F28] bg-[#101511] px-3.5 py-2 text-xs font-semibold text-[#F4F7F2] hover:border-[#B7F34A] transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${connectionStatus === 'checking' ? 'animate-spin' : ''}`} />
            Test Connection
          </button>
        </div>

        {/* Status Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-[#252F28] bg-[#101511] p-4">
          <div className="space-y-1">
            <p className="text-xs text-[#8A9690]">Connection Status</p>
            <div className="flex items-center gap-2 text-sm font-semibold">
              {connectionStatus === 'connected' ? (
                <>
                  <Wifi className="h-4 w-4 text-[#B7F34A]" />
                  <span className="text-[#B7F34A]">Connected</span>
                </>
              ) : connectionStatus === 'checking' ? (
                <span className="text-[#8A9690]">Checking endpoint...</span>
              ) : (
                <>
                  <WifiOff className="h-4 w-4 text-amber-400" />
                  <span className="text-amber-300">Disconnected</span>
                </>
              )}
            </div>
            {lastCheckedAt && (
              <p className="font-mono text-[11px] tabular-nums text-[#8A9690]">
                Last checked: {lastCheckedAt}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <p className="text-xs text-[#8A9690]">Active Base Endpoint</p>
            <p className="font-mono text-xs text-[#F4F7F2] break-all">{activeEndpointDisplay}</p>
            <p className="text-[11px] text-[#8A9690]">
              Analysis runs in the backend worker — keep <span className="font-mono">python -m app.worker</span> running.
            </p>
          </div>
        </div>

        {/* Custom Endpoint Override */}
        <div className="space-y-2">
          <label htmlFor="api-endpoint-input" className="block text-xs font-medium text-[#8A9690]">
            Custom FastAPI / Backend Base URL (leave blank to use the dev proxy to localhost:8000)
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="api-endpoint-input"
              type="url"
              value={endpointInput}
              onChange={(e) => setEndpointInput(e.target.value)}
              placeholder="e.g. http://localhost:8000"
              className="flex-1 rounded-lg border border-[#252F28] bg-[#101511] px-3.5 py-2.5 font-mono text-xs text-[#F4F7F2] placeholder-[#8A9690]/60 focus:border-[#B7F34A] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSaveEndpoint()}
              className="rounded-lg bg-[#B7F34A] px-4 py-2.5 text-xs font-semibold text-[#0A0D0B] hover:bg-[#c8f76e] transition-colors whitespace-nowrap shrink-0"
            >
              Apply Endpoint
            </button>
            {settings.apiBaseUrl && (
              <button
                type="button"
                onClick={() => void handleResetEndpoint()}
                className="rounded-lg border border-[#252F28] bg-[#101511] px-4 py-2.5 text-xs font-medium text-[#8A9690] hover:text-[#F4F7F2] whitespace-nowrap shrink-0"
              >
                Use Default
              </button>
            )}
          </div>
          {savedNotice && (
            <p className="inline-flex items-center gap-1.5 text-xs text-[#B7F34A]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Endpoint settings updated
            </p>
          )}
        </div>

        {/* Endpoint Map */}
        <div className="space-y-2 pt-4 border-t border-[#252F28]">
          <p className="text-xs font-medium text-[#8A9690]">Active REST Routes</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs text-[#8A9690]">
            <div className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2">GET /api/songs</div>
            <div className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2">POST /api/songs/upload</div>
            <div className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2">GET /api/songs/:id</div>
            <div className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2">GET /api/songs/:id/analysis</div>
            <div className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2">POST /api/songs/:id/analyze</div>
            <div className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2">GET /api/songs/:id/audio</div>
            <div className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2">GET /api/analyses/:id/chords</div>
            <div className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2">GET /api/analyses/:id/notes</div>
          </div>
        </div>
      </section>
    </div>
  );
}
