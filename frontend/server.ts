import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { songStore } from './server/store.ts';
import type { AudioFormat } from './server/types.ts';

const PORT = 3000;
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

const upload = multer({
  dest: '/tmp/keychord-tmp',
  limits: { fileSize: MAX_FILE_SIZE },
});

function detectFormat(filename: string, mimeType: string): { format: AudioFormat; mime: string } | null {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.mp3' || mimeType === 'audio/mpeg' || mimeType === 'audio/mp3') {
    return { format: 'MP3', mime: 'audio/mpeg' };
  }
  if (ext === '.wav' || mimeType === 'audio/wav' || mimeType === 'audio/x-wav' || mimeType === 'audio/wave') {
    return { format: 'WAV', mime: 'audio/wav' };
  }
  if (ext === '.m4a' || mimeType === 'audio/mp4' || mimeType === 'audio/x-m4a' || mimeType === 'audio/m4a') {
    return { format: 'M4A', mime: 'audio/mp4' };
  }
  if (ext === '.flac' || mimeType === 'audio/flac' || mimeType === 'audio/x-flac') {
    return { format: 'FLAC', mime: 'audio/flac' };
  }
  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // CORS headers in case an external client connects
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'KeyChord AI Studio API',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/songs', (_req, res) => {
    res.json({ songs: songStore.listSummaries() });
  });

  app.get('/api/songs/:id', (req, res) => {
    const song = songStore.getSong(req.params.id);
    if (!song) {
      res.status(404).json({ detail: 'Song not found' });
      return;
    }
    res.json(song);
  });

  app.get('/api/songs/:id/status', (req, res) => {
    const song = songStore.getSong(req.params.id);
    if (!song) {
      res.status(404).json({ detail: 'Song not found' });
      return;
    }
    res.json({
      id: song.id,
      status: song.status,
      progress: song.progress,
      stage: song.stage,
      errorMessage: song.errorMessage,
    });
  });

  app.get('/api/songs/:id/audio', (req, res) => {
    const source = songStore.getAudioSource(req.params.id);
    if (!source) {
      res.status(404).json({ detail: 'Audio stream not found' });
      return;
    }

    const total = source.size;
    const range = req.headers.range;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', source.mimeType);

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Number.parseInt(parts[0], 10);
      const end = parts[1] ? Number.parseInt(parts[1], 10) : total - 1;
      if (Number.isNaN(start) || start >= total || end >= total || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', chunkSize);
      if (source.buffer) {
        res.end(source.buffer.subarray(start, end + 1));
      } else if (source.filePath) {
        fs.createReadStream(source.filePath, { start, end }).pipe(res);
      }
      return;
    }

    res.setHeader('Content-Length', total);
    if (source.buffer) {
      res.end(source.buffer);
    } else if (source.filePath) {
      fs.createReadStream(source.filePath).pipe(res);
    }
  });

  app.post('/api/songs/upload', (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ detail: 'File exceeds the 50 MB maximum size limit.' });
          return;
        }
        res.status(400).json({ detail: err.message || 'Upload failed.' });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ detail: 'No audio file was provided.' });
        return;
      }

      const detected = detectFormat(file.originalname, file.mimetype);
      if (!detected) {
        fs.unlink(file.path, () => {});
        res.status(400).json({ detail: 'Unsupported audio format. Allowed formats: MP3, WAV, M4A, FLAC.' });
        return;
      }

      const durationRaw = Number.parseFloat(String(req.body?.duration ?? '0'));
      if (durationRaw > 600) {
        fs.unlink(file.path, () => {});
        res.status(400).json({ detail: 'Audio duration exceeds the 10-minute (600s) maximum limit.' });
        return;
      }

      const rawTitle = String(req.body?.title || '').trim();
      const fallbackTitle = path.basename(file.originalname, path.extname(file.originalname));
      const title = rawTitle || fallbackTitle || 'Untitled Track';

      const created = songStore.createUploadedSong({
        title,
        format: detected.format,
        mimeType: detected.mime,
        duration: Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 60,
        fileSizeBytes: file.size,
        tempFilePath: file.path,
      });

      res.status(201).json(created);
    });
  });

  app.post('/api/songs/:id/analyze', (req, res) => {
    const song = songStore.getSong(req.params.id);
    if (!song) {
      res.status(404).json({ detail: 'Song not found' });
      return;
    }
    void songStore.runAnalysis(req.params.id);
    res.json({ id: song.id, status: 'running', message: 'Analysis restarted' });
  });

  app.delete('/api/songs/:id', (req, res) => {
    const deleted = songStore.deleteSong(req.params.id);
    if (!deleted) {
      res.status(404).json({ detail: 'Song not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KeyChord AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
