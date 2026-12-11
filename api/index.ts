import type { Express, Request, Response } from 'express';

let appPromise: Promise<Express> | null = null;

async function getApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = (async () => {
      const { createApp } = await import('../server.js');
      return createApp({ withFrontend: false });
    })().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

export default async function handler(req: Request, res: Response) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (err) {
    console.error('[Vercel API] Invocation error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: 'Server initialization error',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
