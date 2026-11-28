import { useCallback, useState } from "react";

// Only settings that something actually reads belong here. (A "show chord confidence" option will come back
// together with the chord timeline's data.)
export interface Settings {
  accidentals: "sharps" | "flats";
}

const KEY = "keychord.settings";
const DEFAULTS: Settings = { accidentals: "sharps" };

function load(): Settings {
  try {
    const stored: Partial<Settings> = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return { accidentals: stored.accidentals === "flats" ? "flats" : "sharps" };
  } catch {
    return DEFAULTS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable: keep in-memory value */
      }
      return next;
    });
  }, []);
  return { settings, update };
}
