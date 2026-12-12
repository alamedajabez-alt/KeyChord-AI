import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { checkApiHealth } from '../services/api';
import type { AccidentalPreference, AppSettings, NotationStyle } from '../types/music';

const STORAGE_KEY = 'keychord_ai_settings';
const HEALTH_POLL_MS = 15_000;

const DEFAULT_SETTINGS: AppSettings = {
  accidentalPreference: 'auto',
  notationStyle: 'standard',
};

type ConnectionStatus = 'connected' | 'disconnected' | 'checking';

interface SettingsContextValue {
  settings: AppSettings;
  connectionStatus: ConnectionStatus;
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
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('checking');

  // Check the API on load, then keep checking, so the status recovers by itself when the backend
  // is started after the page was opened (there is no manual "Test Connection" button any more).
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        await checkApiHealth();
        if (!cancelled) setConnectionStatus('connected');
      } catch {
        if (!cancelled) setConnectionStatus('disconnected');
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), HEALTH_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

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
    <SettingsContext.Provider value={{ settings, connectionStatus, setAccidentalPreference, setNotationStyle }}>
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
