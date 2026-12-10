import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { checkApiHealth } from '../services/api';
import type { AccidentalPreference, AppSettings, NotationStyle } from '../types/music';

const STORAGE_KEY = 'keychord_ai_settings';

const DEFAULT_SETTINGS: AppSettings = {
  accidentalPreference: 'auto',
  notationStyle: 'standard',
  apiBaseUrl: '',
};

interface SettingsContextValue {
  settings: AppSettings;
  connectionStatus: 'connected' | 'disconnected' | 'checking';
  geminiConfigured: boolean;
  lastCheckedAt: string | null;
  updateSettings: (patch: Partial<AppSettings>) => void;
  recheckConnection: (overrideUrl?: string) => Promise<boolean>;
  setAccidentalPreference: (pref: AccidentalPreference) => void;
  setNotationStyle: (style: NotationStyle) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      accidentalPreference: parsed.accidentalPreference ?? 'auto',
      notationStyle: parsed.notationStyle ?? 'standard',
      apiBaseUrl: parsed.apiBaseUrl ?? '',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'disconnected' | 'checking'>('checking');
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const recheckConnection = useCallback(
    async (overrideUrl?: string) => {
      setConnectionStatus('checking');
      try {
        const res = await checkApiHealth(overrideUrl ?? settings.apiBaseUrl);
        setConnectionStatus('connected');
        setGeminiConfigured(res.geminiConfigured ?? true);
        setLastCheckedAt(new Date().toLocaleTimeString());
        return true;
      } catch {
        setConnectionStatus('disconnected');
        setLastCheckedAt(new Date().toLocaleTimeString());
        return false;
      }
    },
    [settings.apiBaseUrl]
  );

  useEffect(() => {
    void recheckConnection();
  }, [recheckConnection]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const setAccidentalPreference = useCallback(
    (accidentalPreference: AccidentalPreference) => updateSettings({ accidentalPreference }),
    [updateSettings]
  );

  const setNotationStyle = useCallback(
    (notationStyle: NotationStyle) => updateSettings({ notationStyle }),
    [updateSettings]
  );

  return (
    <SettingsContext.Provider
      value={{
        settings,
        connectionStatus,
        geminiConfigured,
        lastCheckedAt,
        updateSettings,
        recheckConnection,
        setAccidentalPreference,
        setNotationStyle,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return ctx;
}
