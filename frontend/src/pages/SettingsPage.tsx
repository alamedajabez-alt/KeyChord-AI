import { SlidersHorizontal } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import type { AccidentalPreference, NotationStyle } from '../types/music';

export function SettingsPage() {
  const { settings, setAccidentalPreference, setNotationStyle } = useSettings();

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1.5 border-b border-[#252F28] pb-6">
        <p className="text-xs font-medium text-[#B7F34A]">Preferences</p>
        <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F2]">
          Settings
        </h1>
        <p className="text-sm text-[#8A9690]">
          Choose how chords and notes are spelled across the studio.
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
    </div>
  );
}
