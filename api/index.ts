import type { Express } from 'express';
import type { IncomingMessage, ServerResponse } from 'http';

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

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    await new Promise<void>((resolve, reject) => {
      const onDone = () => {
        res.removeListener('finish', onDone);
        res.removeListener('close', onDone);
        resolve();
      };
      res.once('finish', onDone);
      res.once('close', onDone);
      try {
        (app as unknown as (req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void) => void)(
          req,
          res,
          (err?: unknown) => {
            if (err) reject(err);
            else onDone();
          }
        );
      } catch (err) {
        onDone();
        reject(err);
      }
    });
  } catch (err) {
    console.error('[Vercel API] Invocation error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          message: 'Server initialization error',
          detail: err instanceof Error ? err.message : String(err),
        })
      );
    }
  }
}
