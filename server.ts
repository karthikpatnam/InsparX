import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  connectDatabase,
  isMongoConnected,
  isSupabaseConfigured,
  isSupabaseConnected,
} from './server/config/db.js';
import { validateJwtConfig } from './server/middleware/auth.js';
import adminRoutes from './server/routes/admin.js';
import assistantRoutes from './server/routes/assistant.js';
import authRoutes from './server/routes/auth.js';
import claimsRoutes from './server/routes/claims.js';
import dashboardRoutes from './server/routes/dashboard.js';
import notificationsRoutes from './server/routes/notifications.js';
import partnerRoutes from './server/routes/partner.js';
import policyRoutes from './server/routes/policy.js';
import profileRoutes from './server/routes/profile.js';
import publicRoutes from './server/routes/public.js';
import referralsRoutes from './server/routes/referrals.js';
import rewardsRoutes from './server/routes/rewards.js';
import shiftsRoutes from './server/routes/shifts.js';
import walletRoutes from './server/routes/wallet.js';
import weatherRoutes from './server/routes/weather.js';
import { getUploadsDir } from './server/services/evidenceService.js';
import { startParametricSweepScheduler } from './server/services/parametricEngine.js';
import { ensureDemoAndAdminAccounts } from './server/services/seedUsers.js';
import { startWeeklyBillingScheduler } from './server/services/walletService.js';

export interface CreateAppOptions {
  withFrontend?: boolean;
}

export async function createApp(options: CreateAppOptions = {}) {
  const { withFrontend = process.env.NODE_ENV !== 'test' } = options;

  validateJwtConfig();
  await connectDatabase();
  await ensureDemoAndAdminAccounts();

  const app = express();
  app.set('trust proxy', 1);

  const isProd = process.env.NODE_ENV === 'production';
  app.use(
    helmet({
      contentSecurityPolicy: isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", 'https://accounts.google.com'],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: [
                "'self'",
                'data:',
                'blob:',
                'https://*.tile.openstreetmap.org',
                'https://*.basemaps.cartocdn.com',
                'https://*.googleusercontent.com',
              ],
              connectSrc: [
                "'self'",
                'https://api.open-meteo.com',
                'https://air-quality-api.open-meteo.com',
                'https://geocoding-api.open-meteo.com',
                'https://accounts.google.com',
                'https://oauth2.googleapis.com',
              ],
              frameSrc: ["'self'", 'https://accounts.google.com'],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(express.json({ limit: '100kb' }));

  const apiRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.RATE_LIMIT_DISABLED === 'true',
    message: { success: false, message: 'Too many API requests, please slow down.' },
  });
  app.use('/api', apiRateLimiter);

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    const database = isSupabaseConnected()
      ? 'supabase'
      : isMongoConnected()
      ? 'mongodb'
      : 'local-json-fallback';
    res.json({
      status: 'ok',
      database,
      supabaseConfigured: isSupabaseConfigured(),
      supabaseSchemaReady: isSupabaseConnected(),
      timestamp: new Date().toISOString(),
    });
  });

  // Structured REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/auth/admin', adminRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/policies', policyRoutes);
  app.use('/api/claims', claimsRoutes);
  app.use('/api/weather', weatherRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/shifts', shiftsRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/rewards', rewardsRoutes);
  app.use('/api/referrals', referralsRoutes);
  app.use('/api/assistant', assistantRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/partner', partnerRoutes);
  app.use('/api', dashboardRoutes);

  app.use('/uploads', express.static(getUploadsDir()));

  if (!process.env.VERCEL) {
    startParametricSweepScheduler();
    startWeeklyBillingScheduler();
  }

  // Explicit 404 for unknown API paths so they don't fall through to SPA HTML
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ success: false, message: 'API endpoint not found' });
  });

  if (withFrontend) {
    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  // Global JSON error handler
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({ success: false, message: 'Request payload too large (max 100KB).' });
      return;
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      res.status(400).json({ success: false, message: 'Malformed JSON in request body.' });
      return;
    }
    console.error('[Server] Unhandled error:', err);
    res.status(err?.status || 500).json({
      success: false,
      message: isProd ? 'Internal server error' : err?.message || 'Internal server error',
    });
  });

  return app;
}

const currentFile = typeof import.meta?.url === 'string' ? fileURLToPath(import.meta.url) : '';
const isMainModule =
  Boolean(currentFile) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(currentFile).toLowerCase();

if (isMainModule) {
  const PORT = Number(process.env.PORT) || 3000;
  createApp({ withFrontend: true })
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`InsparX server running on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start InsparX server:', err);
      process.exit(1);
    });
}
