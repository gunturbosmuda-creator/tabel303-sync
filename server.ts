import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchLiveResultsOverlay } from './lib/fetchLiveResults.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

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

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PANEL1302 server listening on http://localhost:${PORT}`);
  });
}

startServer();
