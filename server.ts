import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import fs from 'fs';
import helmet from 'helmet';
import http from 'http';
import path from 'path';
import { config } from './server/config.ts';
import { verifyAdminToken, verifyCustomerToken } from './server/crypto.ts';
import { db } from './server/db/manager.ts';
import { runMigrations } from './server/db/schema.ts';
import { realtime } from './server/realtime/ws.ts';
import adminAuthRoutes from './server/routes/adminAuth.ts';
import adminCoreRoutes from './server/routes/adminCore.ts';
import adminInfraRoutes from './server/routes/adminInfra.ts';
import authRoutes from './server/routes/auth.ts';
import customerRoutes from './server/routes/customer.ts';
import publicRoutes from './server/routes/public.ts';
import setupRoutes from './server/routes/setup.ts';
import { rateLimit, verifyCsrfOrigin } from './server/security/middleware.ts';

async function bootstrapServer() {
  await db.init();
  try {
    await runMigrations();
  } catch (err) {
    if (!db.getStatus().isExternal) {
      console.log('[DB] Rebuilding local PostgreSQL catalog after interrupted state...');
      await db.resetLocalPglite();
      await runMigrations();
    } else {
      throw err;
    }
  }
  const restored = await db.restoreLocalSnapshotIfNeeded();
  if (restored) {
    await runMigrations();
  }
  await db.flushLocalState();
  db.startHealthMonitor();

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Allows Vite module scripts & dynamic Admin-configured CDN image URLs
      crossOriginEmbedderPolicy: false,
      frameguard: false, // Allows preview inside AI Studio iframe
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(verifyCsrfOrigin);

  // Serve persisted local uploads (used only if Admin hasn't added R2/Cloudinary/ImageKit yet)
  const localUploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
  fs.mkdirSync(localUploadsDir, { recursive: true });
  app.use('/uploads', express.static(localUploadsDir, { maxAge: '30d' }));

  // Dynamic White-Label PWA Manifest (Doc 05)
  app.get('/manifest.json', async (_req, res) => {
    try {
      const [idRes, themeRes] = await Promise.all([
        db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'store_identity' LIMIT 1`),
        db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'theme_config' LIMIT 1`),
      ]);
      const identity = idRes.rows[0]?.value || {};
      const theme = themeRes.rows[0]?.value || {};
      const siteName = String(identity.site_name || 'BazarBD Store');
      const shortName = siteName.slice(0, 12);

      res.setHeader('Content-Type', 'application/manifest+json');
      res.json({
        id: '/',
        name: siteName,
        short_name: shortName,
        description: String(identity.tagline || 'Trusted Online Marketplace'),
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: String(theme.brand_primary || '#f85606'),
        background_color: String(theme.bg_surface || '#ffffff'),
        icons: [
          {
            src: String(identity.pwa_icon_192 || '/pwa-192x192.png'),
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: String(identity.pwa_icon_512 || '/pwa-512x512.png'),
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      });
    } catch {
      res.status(500).json({ error: 'Failed to generate manifest' });
    }
  });

  // General API rate limit
  app.use('/api/v1', rateLimit(120, 60_000, 'api'));

  // SSE Realtime Fallback
  app.get('/api/v1/events', (req, res) => {
    const mode = String(req.query.mode || 'customer');
    const token =
      mode === 'admin'
        ? String(req.cookies?.admin_token || req.query.token || '')
        : String(req.cookies?.store_token || req.query.token || '');

    if (mode === 'admin') {
      const adm = verifyAdminToken(token);
      if (adm && adm.two_fa_verified) {
        return realtime.registerSse(res, { userId: adm.sub, isAdmin: true });
      }
    } else {
      const cust = verifyCustomerToken(token);
      if (cust) {
        return realtime.registerSse(res, { userId: cust.sub, isAdmin: false });
      }
    }
    realtime.registerSse(res, { userId: 'guest', isAdmin: false });
  });

  // API v1 Routes
  app.use('/api/v1/setup', setupRoutes);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1', publicRoutes);
  app.use('/api/v1', customerRoutes);

  if (config.enableAdminRoutes && config.appMode !== 'storefront') {
    app.use('/api/v1/admin-auth', adminAuthRoutes);
    app.use('/api/v1/admin', adminCoreRoutes);
    app.use('/api/v1/admin', adminInfraRoutes);
  }

  // Runtime client config endpoint (no secrets)
  app.get('/api/v1/runtime-config', (_req, res) => {
    res.json({
      appMode: config.appMode,
      enableAdminRoutes: config.enableAdminRoutes,
      adminPortalPath: config.adminPortalPath,
    });
  });

  // Global JSON error handler for /api/v1 (prevents Multer / unhandled errors from returning HTML 500)
  app.use('/api/v1', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const e = err as { status?: number; statusCode?: number; code?: string; message?: string };
    if (e?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Image file is too large (maximum 20MB allowed)' });
    }
    const status = e?.status || e?.statusCode || 500;
    console.error('[API Error]', err);
    return res.status(status).json({ error: e?.message || 'Internal server error' });
  });

  const server = http.createServer(app);
  realtime.attach(server);

  if (!config.isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
        hmr: { server },
      },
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

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`[Server] Running on http://0.0.0.0:${config.port} (mode: ${config.appMode})`);
  });

  let isShuttingDown = false;
  const gracefulShutdown = async () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    const failsafe = setTimeout(() => process.exit(0), 1500);
    failsafe.unref();
    try {
      server.close();
      server.closeAllConnections?.();
      await db.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

bootstrapServer().catch((err) => {
  console.error('[Fatal Boot Error]', err);
  process.exit(1);
});
