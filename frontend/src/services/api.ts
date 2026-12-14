import type { HealthResponse, SongRecord, SongSummary } from '../types/music';
import {
  mapAnalysisState,
  mapSongRecord,
  mapSongSummary,
  rememberSongTitle,
  type ApiAnalysis,
  type ApiChord,
  type ApiNote,
  type ApiSong,
} from './mappers';

const SETTINGS_STORAGE_KEY = 'keychord_ai_settings';

/**
 * Where the API lives. Order: the URL saved on the Settings page, then VITE_API_BASE_URL (build-time),
 * then '' = same origin. In development "same origin" is the Vite dev server, which proxies /api to the
 * FastAPI backend (see vite.config.ts), so no CORS setup is needed.
 */
export function getStoredApiBaseUrl(): string {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { apiBaseUrl?: string };
      const saved = (parsed.apiBaseUrl ?? '').trim().replace(/\/+$/, '');
      if (saved) return saved;
    }
  } catch {
    // fall through to the build-time default
  }
  return ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');
}

function buildUrl(path: string, baseOverride?: string): string {
  const base = baseOverride !== undefined ? baseOverride.trim().replace(/\/+$/, '') : getStoredApiBaseUrl();
  return base ? `${base}${path}` : path;
}

/** FastAPI sends `detail` as a string, or as a list of {msg} objects for 422 validation errors. */
async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: unknown; message?: string; error?: string };
    if (typeof data.detail === 'string') return data.detail;
    if (Array.isArray(data.detail)) {
      const msgs = data.detail
        .map((d) => (d && typeof d === 'object' && 'msg' in d ? String((d as { msg: unknown }).msg) : ''))
        .filter(Boolean);
      if (msgs.length) return msgs.join('; ');
    }
    return data.message || data.error || `Request failed (${res.status})`;
  } catch {
    return `Request failed with status ${res.status}`;
  }
}

const UNREACHABLE =
  'Cannot reach the KeyChord API. Make sure the backend is running (uvicorn app.main:app --reload on port 8000).';

async function request(path: string, init?: RequestInit, baseOverride?: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(buildUrl(path, baseOverride), init);
  } catch {
    throw new Error(UNREACHABLE);
  }
  if (!res.ok) {
    // The dev proxy answers 5xx with an empty body when the backend is down.
    if ((res.status === 502 || res.status === 503 || res.status === 504) && !res.headers.get('content-type')?.includes('json')) {
      throw new Error(UNREACHABLE);
    }
    throw new Error(await parseErrorMessage(res));
  }
  return res;
}

async function getJson<T>(path: string, baseOverride?: string): Promise<T> {
  return (await request(path, undefined, baseOverride)).json() as Promise<T>;
}

// ---- Health ----

export async function checkApiHealth(baseOverride?: string): Promise<HealthResponse> {
  const live = await getJson<{ status: string }>('/api/health', baseOverride);
  if (live.status !== 'ok') throw new Error('The API reported an unhealthy status.');
  try {
    await request('/api/health/db', undefined, baseOverride);
  } catch (err) {
    if (err instanceof Error && err.message === UNREACHABLE) throw err;
    throw new Error('The API is running but cannot reach its database. Is PostgreSQL up and migrated (alembic upgrade head)?');
  }
  return { status: 'ok', service: 'KeyChord AI API' };
}

// ---- Analyses ----

/** The song's most recent analysis, or null if it was never analyzed (the backend answers 404 for that). */
async function fetchLatestAnalysis(songId: string): Promise<ApiAnalysis | null> {
  let res: Response;
  try {
    res = await fetch(buildUrl(`/api/songs/${encodeURIComponent(songId)}/analysis`));
  } catch {
    throw new Error(UNREACHABLE);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  return (await res.json()) as ApiAnalysis;
}

// Completed analyses never change, so their chord counts are fetched once per session.
const chordCountCache = new Map<string, number>();

async function chordCountFor(analysis: ApiAnalysis | null): Promise<number> {
  if (!analysis || analysis.status !== 'completed') return 0;
  const cached = chordCountCache.get(analysis.id);
  if (cached !== undefined) return cached;
  const chords = await getJson<ApiChord[]>(`/api/analyses/${analysis.id}/chords`);
  chordCountCache.set(analysis.id, chords.length);
  return chords.length;
}

// ---- Songs ----

export async function fetchSongs(): Promise<SongSummary[]> {
  const songs = await getJson<ApiSong[]>('/api/songs?limit=200');
  return Promise.all(
    songs.map(async (song) => {
      try {
        const analysis = await fetchLatestAnalysis(song.id);
        return mapSongSummary(song, analysis, await chordCountFor(analysis));
      } catch {
        // One song's analysis failing to load must not blank the whole library.
        return mapSongSummary(song, null, 0);
      }
    })
  );
}

export async function fetchSongById(songId: string): Promise<SongRecord> {
  const song = await getJson<ApiSong>(`/api/songs/${encodeURIComponent(songId)}`);
  const analysis = await fetchLatestAnalysis(songId);

  let chords: ApiChord[] = [];
  let notes: ApiNote[] = [];
  if (analysis?.status === 'completed') {
    [chords, notes] = await Promise.all([
      getJson<ApiChord[]>(`/api/analyses/${analysis.id}/chords`),
      getJson<ApiNote[]>(`/api/analyses/${analysis.id}/notes`),
    ]);
    chordCountCache.set(analysis.id, chords.length);
  }
  return mapSongRecord(song, analysis, chords, notes);
}

/** Lightweight poll target: the latest analysis state for a song. */
export async function fetchSongStatus(songId: string): Promise<{
  id: string;
  status: SongRecord['status'];
  progress: number;
  stage: string;
  errorMessage: string | null;
}> {
  const state = mapAnalysisState(await fetchLatestAnalysis(songId));
  return { id: songId, status: state.status, progress: state.progress, stage: state.stage, errorMessage: state.errorMessage };
}

/** Queues an analysis (or returns the one already queued/running). Poll fetchSongStatus for progress. */
export async function triggerSongAnalysis(songId: string): Promise<void> {
  await request(`/api/songs/${encodeURIComponent(songId)}/analyze`, { method: 'POST' });
}

export async function deleteSongById(songId: string): Promise<void> {
  await request(`/api/songs/${encodeURIComponent(songId)}`, { method: 'DELETE' }); // 204, no body
}

export function resolveSongAudioUrl(song: Pick<SongRecord, 'id' | 'audioUrl'>): string {
  const raw = song.audioUrl || `/api/songs/${song.id}/audio`;
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  return buildUrl(raw);
}

/** Uploads the file, then queues its analysis (the backend does not start one on upload). */
export function uploadSongFile(params: {
  file: File;
  title: string;
  duration: number;
  onProgress: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<SongRecord> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.append('file', params.file); // the backend reads only `file`; title and duration come from the file itself

    xhr.open('POST', buildUrl('/api/songs/upload'));

    if (params.signal) {
      if (params.signal.aborted) {
        reject(new DOMException('Upload cancelled', 'AbortError'));
        return;
      }
      params.signal.addEventListener('abort', () => xhr.abort());
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        params.onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = async () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { detail?: unknown };
          if (typeof parsed.detail === 'string') {
            reject(new Error(parsed.detail));
            return;
          }
          if (Array.isArray(parsed.detail) && parsed.detail[0]?.msg) {
            reject(new Error(String(parsed.detail[0].msg)));
            return;
          }
        } catch {
          // not JSON (e.g. a proxy error page)
        }
        reject(new Error(xhr.status >= 502 ? UNREACHABLE : `Upload failed (${xhr.status})`));
        return;
      }

      let created: ApiSong;
      try {
        created = JSON.parse(xhr.responseText) as ApiSong;
      } catch {
        reject(new Error('Invalid server response after upload.'));
        return;
      }

      if (params.title.trim()) rememberSongTitle(created.id, params.title.trim());
      params.onProgress(100);

      // Start the analysis. If this fails the upload still succeeded; the Studio offers an "Analyze" button.
      let analysis: ApiAnalysis | null = null;
      try {
        await triggerSongAnalysis(created.id);
        analysis = await fetchLatestAnalysis(created.id);
      } catch {
        analysis = null;
      }
      resolve(mapSongRecord(created, analysis, [], []));
    };

    xhr.onerror = () => reject(new Error(UNREACHABLE));
    xhr.onabort = () => reject(new DOMException('Upload cancelled by user', 'AbortError'));

    xhr.send(formData);
  });
}
