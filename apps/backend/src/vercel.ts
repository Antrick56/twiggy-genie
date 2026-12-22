import type { Express, Request, Response } from 'express';
import { createDbClient } from './db/database.js';
import { ensureDatasetSeeded } from './services/datasetService.js';
import { createApp } from './app.js';

let cachedAppPromise: Promise<Express> | null = null;

async function getExpressApp(): Promise<Express> {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const db = await createDbClient();
      await ensureDatasetSeeded(db);
      const ctx = createApp(db);
      return ctx.app;
    })().catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}

export default async function handler(req: Request, res: Response): Promise<void> {
  const app = await getExpressApp();
  app(req, res);
}
