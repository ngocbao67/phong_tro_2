/**
 * Local development bootstrap for PhongTro Thai Nguyen.
 * This file starts the Express app only for local runs.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { Request, Response } from 'express';
import { ensureDatabaseConnection } from './db.js';
import app from './app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

async function startServer() {
  const distIndexPath = path.resolve(__dirname, '..', 'dist', 'index.html');
  const isProduction = process.env.SERVE_DIST === 'true' && fs.existsSync(distIndexPath);
  const apiOnly = process.env.API_ONLY === 'true';

  try {
    await ensureDatabaseConnection();
  } catch (error) {
    console.error('Server startup failed because SQLite database initialization failed:', error);
    process.exit(1);
  }

  if (apiOnly) {
    console.log('Starting API-only backend');
  } else if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, '..', 'dist')));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, '..', 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
