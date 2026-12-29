import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchLiveResultsOverlay } from './lib/fetchLiveResults.ts';
import {
  formatGeminiError,
  runAiChat,
  type AiChatRequestBody,
} from './lib/geminiClient.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/live-results', async (_req, res) => {
    try {
      const data = await fetchLiveResultsOverlay();
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal memuat data live.',
        categories: {},
      });
    }
  });

  app.post('/api/ai-chat', async (req, res) => {
    try {
      const body = (req.body ?? {}) as AiChatRequestBody;
      const reply = await runAiChat(body);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ reply });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const setNoStoreHeaders = (res: express.Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    };

    app.use(
      express.static(distDir, {
        etag: true,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/version.json') ||
            normalized.endsWith('/sw.js') ||
            normalized.endsWith('/registerSW.js') ||
            normalized.endsWith('/manifest.webmanifest')
          ) {
            setNoStoreHeaders(res);
          } else if (/\.(js|css)$/i.test(normalized)) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        },
      })
    );

    app.get('*', (_req, res) => {
      setNoStoreHeaders(res);
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PANEL1302 server listening on http://localhost:${PORT}`);
  });
}

startServer();
