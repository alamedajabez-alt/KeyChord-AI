import type {
  AnalysisStatus,
  AuthUser,
  AudioFormat,
  ChordEvent,
  HealthResponse,
  PianoVoicing,
  SongAnalysis,
  SongRecord,
  SongSummary,
  TranscribedNote,
} from '../types/music';

/**
 * API client for the KeyChord FastAPI backend.
 *
 * The backend speaks snake_case and splits a song across several endpoints
 * (songs, latest analysis, chords, notes). The UI works with one camelCase
 * `SongRecord`, so this module fetches the pieces and assembles them.
 */

const TITLE_STORAGE_KEY = 'keychord_ai_song_titles';

// ---------------------------------------------------------------------------
// Backend response shapes (see backend/app/schemas)
// ---------------------------------------------------------------------------

interface ApiSong {
  id: string;
  original_filename: string;
  duration: number;
  audio_format: string;
  size_bytes: number;
  created_at: string;
}

interface ApiAnalysis {
  id: string;
  song_id: string;
  status: AnalysisStatus;
  stage: string | null;
  progress: number; // 0..1
  error_message: string | null;
  estimated_key: string | null;
  tempo: number | null;
}

interface ApiVoicing {
  left_hand_notes: string[];
  right_hand_notes: string[];
  voicing_type: string;
}

interface ApiChord {
  id: string;
  chord_name: string;
  root_note: string;
  chord_quality: string;
  bass_note: string | null;
  start_time: number;
  end_time: number;
  confidence: number;
  uncertain: boolean;
  voicing: ApiVoicing | null;
}

interface ApiNote {
  id: string;
  pitch: number;
  note_name: string;
  octave: number;
  start_time: number;
  end_time: number;
  confidence: number;
  estimated_hand: 'left' | 'right' | 'unknown';
}

// ---------------------------------------------------------------------------
// Base URL + low-level helpers
// ---------------------------------------------------------------------------

/**
 * Backend address. Empty (the default) means "same origin": in development the Vite proxy forwards /api to the
 * FastAPI server on port 8000. Set VITE_API_BASE_URL in frontend/.env only to reach an API hosted elsewhere.
 */
function getApiBaseUrl(): string {
  const envBase = (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? '';
  return envBase.trim().replace(/\/+$/, '');
}

function buildUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Called when the server answers 401 to a request that needed a login (an expired or revoked session).
 * AuthContext registers this so the app can return to the sign-in page. The server, not this client, decides
 * who is signed in: the browser only holds an HttpOnly cookie that JavaScript cannot read.
 */
let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: unknown; message?: string; error?: string };
    if (typeof data.detail === 'string') return data.detail;
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      // FastAPI validation errors: [{ msg, loc, ... }]
      const first = data.detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    return data.message || data.error || `Request failed (${res.status})`;
  } catch {
    return `Request failed with status ${res.status}`;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // credentials: 'include' sends the session cookie (also to a separately hosted API, if one is configured).
  const res = await fetch(buildUrl(path), { ...init, credentials: 'include' });
  if (!res.ok) {
    // A 401 from the sign-in/sign-up endpoints just means "wrong credentials"; anywhere else it means the session is gone.
    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      unauthorizedHandler?.();
      throw new ApiError(SESSION_EXPIRED_MESSAGE, 401);
    }
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Mapping helpers
// ---------------------------------------------------------------------------

const PITCH_CLASS: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6,
  G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

const MIME_BY_FORMAT: Record<AudioFormat, string> = {
  MP3: 'audio/mpeg',
  WAV: 'audio/wav',
  M4A: 'audio/mp4',
  FLAC: 'audio/flac',
};

/** "C#4" -> 61 (scientific pitch, C4 = 60). Returns null if it can't be parsed. */
function noteNameToMidi(name: string): number | null {
  const m = name.trim().match(/^([A-Ga-g][#b]?)(-?\d+)$/);
  if (!m) return null;
  const pc = PITCH_CLASS[m[1].charAt(0).toUpperCase() + m[1].slice(1)];
  if (pc === undefined) return null;
  return (Number(m[2]) + 1) * 12 + pc;
}

function pitchClassName(name: string): string {
  return name.replace(/-?\d+$/, '');
}

function toAudioFormat(raw: string): AudioFormat {
  const upper = raw.toUpperCase();
  return (['MP3', 'WAV', 'M4A', 'FLAC'] as const).includes(upper as AudioFormat) ? (upper as AudioFormat) : 'MP3';
}

function humanizeStage(stage: string | null, status: AnalysisStatus): string {
  if (stage) {
    const text = stage.replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  switch (status) {
    case 'queued':
      return 'Waiting for the analysis worker';
    case 'running':
      return 'Analyzing audio';
    case 'completed':
      return 'Analysis complete';
    case 'failed':
      return 'Analysis failed';
  }
}

function readTitleOverrides(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(TITLE_STORAGE_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function rememberTitle(songId: string, title: string): void {
  try {
    const all = readTitleOverrides();
    all[songId] = title;
    localStorage.setItem(TITLE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // storage is optional
  }
}

/** Titles typed in the upload form are only display labels cached per song id; drop them when the user signs out. */
function clearLocalSongLabels(): void {
  try {
    localStorage.removeItem(TITLE_STORAGE_KEY);
  } catch {
    // storage is optional
  }
}

function titleFor(song: ApiSong): string {
  return readTitleOverrides()[song.id] || song.original_filename.replace(/\.[^.]+$/, '');
}

/** The backend has no cover art, so draw a stable placeholder from the song id. */
function coverFor(song: ApiSong): string {
  let hash = 0;
  for (let i = 0; i < song.id.length; i++) hash = (hash * 31 + song.id.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hue},55%,30%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360},60%,12%)"/>` +
    `</linearGradient></defs><rect width="160" height="160" fill="url(#g)"/>` +
    `<g fill="#F4F7F2" fill-opacity=".85"><rect x="52" y="58" width="12" height="44" rx="3"/>` +
    `<rect x="74" y="58" width="12" height="44" rx="3"/><rect x="96" y="58" width="12" height="44" rx="3"/></g></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function mapChord(c: ApiChord): { chord: ChordEvent; voicing: PianoVoicing | null } {
  const root = c.root_note;
  const bass = c.bass_note ?? c.root_note;

  // Chord tones come from the suggested voicing, which contains every chord tone; order them from the root up.
  let tones: string[] = [root];
  if (c.voicing) {
    const rootPc = PITCH_CLASS[root] ?? 0;
    const seen = new Map<string, number>();
    for (const n of c.voicing.right_hand_notes) {
      const name = pitchClassName(n);
      const pc = PITCH_CLASS[name];
      if (pc !== undefined && !seen.has(name)) seen.set(name, (pc - rootPc + 12) % 12);
    }
    if (seen.size > 0) {
      tones = [...seen.entries()].sort((a, b) => a[1] - b[1]).map(([name]) => name);
    }
  }

  const chord: ChordEvent = {
    id: c.id,
    chordName: c.chord_name,
    root,
    bass,
    quality: c.chord_quality,
    tones,
    startTime: c.start_time,
    endTime: c.end_time,
    confidence: c.confidence,
    uncertain: c.uncertain,
  };

  const voicing: PianoVoicing | null = c.voicing
    ? {
        chordId: c.id,
        voicingType: c.voicing.voicing_type,
        leftHandNotes: c.voicing.left_hand_notes,
        rightHandNotes: c.voicing.right_hand_notes,
        leftHandMidi: c.voicing.left_hand_notes.map(noteNameToMidi).filter((n): n is number => n !== null),
        rightHandMidi: c.voicing.right_hand_notes.map(noteNameToMidi).filter((n): n is number => n !== null),
      }
    : null;

  return { chord, voicing };
}

function mapNote(n: ApiNote): TranscribedNote {
  // The backend only estimates the hand; fall back to a split at middle C when it doesn't know.
  const hand = n.estimated_hand === 'unknown' ? (n.pitch >= 60 ? 'right' : 'left') : n.estimated_hand;
  return {
    id: n.id,
    noteName: n.note_name,
    octave: n.octave,
    midi: n.pitch,
    startTime: n.start_time,
    endTime: n.end_time,
    hand,
    velocity: n.confidence,
  };
}

/** Latest analysis of a song, or null if it was never analyzed. */
async function fetchLatestAnalysis(songId: string): Promise<ApiAnalysis | null> {
  try {
    return await request<ApiAnalysis>(`/api/songs/${encodeURIComponent(songId)}/analysis`, { cache: 'no-store' });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

async function fetchAnalysisDetail(analysis: ApiAnalysis): Promise<SongAnalysis> {
  const [chords, notes] = await Promise.all([
    request<ApiChord[]>(`/api/analyses/${analysis.id}/chords`),
    request<ApiNote[]>(`/api/analyses/${analysis.id}/notes`),
  ]);
  const mapped = chords.map(mapChord);
  return {
    tempoBpm: analysis.tempo !== null ? Math.round(analysis.tempo) : null,
    keySignature: analysis.estimated_key,
    chords: mapped.map((m) => m.chord),
    transcribedNotes: notes.map(mapNote),
    voicings: mapped.map((m) => m.voicing).filter((v): v is PianoVoicing => v !== null),
  };
}

function baseSongFields(song: ApiSong, analysis: ApiAnalysis | null) {
  const status: AnalysisStatus = analysis?.status ?? 'queued';
  return {
    id: song.id,
    title: titleFor(song),
    format: toAudioFormat(song.audio_format),
    duration: song.duration,
    fileSizeBytes: song.size_bytes,
    uploadedAt: song.created_at,
    coverUrl: coverFor(song),
    status,
    progress: status === 'completed' ? 100 : Math.round((analysis?.progress ?? 0) * 100),
    stage: analysis ? humanizeStage(analysis.stage, analysis.status) : 'Waiting to start analysis',
    errorMessage: analysis?.status === 'failed' ? analysis.error_message ?? 'Analysis failed.' : null,
  };
}

async function buildSongRecord(song: ApiSong, analysis: ApiAnalysis | null): Promise<SongRecord> {
  const base = baseSongFields(song, analysis);
  const details = analysis?.status === 'completed' ? await fetchAnalysisDetail(analysis) : null;
  return {
    ...base,
    mimeType: MIME_BY_FORMAT[base.format],
    audioUrl: `/api/songs/${song.id}/audio`,
    analysis: details,
  };
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

/** The account behind the current session cookie, or null when nobody is signed in. */
export async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    return await request<AuthUser>('/api/auth/me', { cache: 'no-store' });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export async function registerAccount(input: { name: string; email: string; password: string }): Promise<AuthUser> {
  clearLocalSongLabels();
  return request<AuthUser>('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function loginAccount(input: { email: string; password: string }): Promise<AuthUser> {
  clearLocalSongLabels();
  return request<AuthUser>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function logoutAccount(): Promise<void> {
  try {
    await request<void>('/api/auth/logout', { method: 'POST' });
  } finally {
    clearLocalSongLabels();
  }
}

// ---------------------------------------------------------------------------
// Public API (same signatures the pages already use)
// ---------------------------------------------------------------------------

export async function checkApiHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health', { cache: 'no-store' });
}

export async function fetchSongs(): Promise<SongSummary[]> {
  const songs = await request<ApiSong[]>('/api/songs');
  return Promise.all(
    songs.map(async (song): Promise<SongSummary> => {
      let analysis: ApiAnalysis | null = null;
      try {
        analysis = await fetchLatestAnalysis(song.id);
      } catch {
        // a failed lookup for one song should not hide the whole library
      }
      const base = baseSongFields(song, analysis);
      let details: SongAnalysis | null = null;
      if (analysis?.status === 'completed') {
        try {
          details = await fetchAnalysisDetail(analysis);
        } catch {
          // show the song without its counts
        }
      }
      return {
        ...base,
        tempoBpm: details?.tempoBpm ?? null,
        keySignature: details?.keySignature ?? null,
        chordCount: details?.chords.length ?? 0,
      };
    })
  );
}

export async function fetchSongById(songId: string): Promise<SongRecord> {
  const song = await request<ApiSong>(`/api/songs/${encodeURIComponent(songId)}`);
  const analysis = await fetchLatestAnalysis(songId);
  return buildSongRecord(song, analysis);
}

export async function fetchSongStatus(songId: string): Promise<{
  id: string;
  status: SongRecord['status'];
  progress: number;
  stage: string;
  errorMessage: string | null;
}> {
  let analysis = await fetchLatestAnalysis(songId);
  if (!analysis) {
    // Never analyzed (e.g. uploaded before analysis was auto-started): start it now. The endpoint is idempotent.
    await triggerSongAnalysis(songId);
    analysis = await fetchLatestAnalysis(songId);
  }
  const status: AnalysisStatus = analysis?.status ?? 'queued';
  return {
    id: songId,
    status,
    progress: status === 'completed' ? 100 : Math.round((analysis?.progress ?? 0) * 100),
    stage: analysis ? humanizeStage(analysis.stage, analysis.status) : 'Waiting to start analysis',
    errorMessage: analysis?.status === 'failed' ? analysis.error_message ?? 'Analysis failed.' : null,
  };
}

export async function triggerSongAnalysis(songId: string): Promise<void> {
  await request<unknown>(`/api/songs/${encodeURIComponent(songId)}/analyze`, { method: 'POST' });
}

export async function deleteSongById(songId: string): Promise<void> {
  await request<void>(`/api/songs/${encodeURIComponent(songId)}`, { method: 'DELETE' });
}

export function resolveSongAudioUrl(song: Pick<SongRecord, 'id' | 'audioUrl'>): string {
  const raw = song.audioUrl || `/api/songs/${song.id}/audio`;
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
    return raw;
  }
  return buildUrl(raw);
}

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
    formData.append('file', params.file);

    xhr.open('POST', buildUrl('/api/songs/upload'));
    xhr.withCredentials = true; // send the session cookie

    if (params.signal) {
      if (params.signal.aborted) {
        reject(new DOMException('Upload cancelled', 'AbortError'));
        return;
      }
      params.signal.addEventListener('abort', () => {
        xhr.abort();
      });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        params.onProgress(pct);
      }
    };

    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        params.onProgress(100);
        let created: ApiSong;
        try {
          created = JSON.parse(xhr.responseText) as ApiSong;
        } catch {
          reject(new Error('Invalid server response after upload.'));
          return;
        }

        // The backend stores the file under its own name; remember the title the user typed.
        if (params.title.trim()) rememberTitle(created.id, params.title.trim());

        // Uploading does not start analysis on the backend, so queue it here.
        try {
          await triggerSongAnalysis(created.id);
        } catch {
          // The studio page will start it when it finds the song unanalyzed.
        }

        const base = baseSongFields(created, null);
        resolve({
          ...base,
          mimeType: MIME_BY_FORMAT[base.format],
          audioUrl: `/api/songs/${created.id}/audio`,
          analysis: null,
        });
      } else if (xhr.status === 401) {
        unauthorizedHandler?.();
        reject(new Error(SESSION_EXPIRED_MESSAGE));
      } else {
        try {
          const parsed = JSON.parse(xhr.responseText) as { detail?: unknown; message?: string };
          const detail = typeof parsed.detail === 'string' ? parsed.detail : undefined;
          reject(new Error(detail || parsed.message || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading audio file.'));
    };

    xhr.onabort = () => {
      reject(new DOMException('Upload cancelled by user', 'AbortError'));
    };

    xhr.send(formData);
  });
}
