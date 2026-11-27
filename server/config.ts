import crypto from 'crypto';

// Generate ephemeral per-process fallback keys ONLY if env vars are unset so dev/preview works immediately
// without hardcoded secrets. Production deployments should configure JWT_SECRET, ADMIN_JWT_SECRET, ENCRYPTION_KEY.
const runtimeFallbacks = {
  jwtSecret: crypto.randomBytes(32).toString('hex'),
  adminJwtSecret: crypto.randomBytes(32).toString('hex'),
  encryptionKey: crypto.randomBytes(32).toString('hex'),
};

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  appUrl: (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  jwtSecret: process.env.JWT_SECRET?.trim() || runtimeFallbacks.jwtSecret,
  adminJwtSecret: process.env.ADMIN_JWT_SECRET?.trim() || runtimeFallbacks.adminJwtSecret,
  encryptionKey: process.env.ENCRYPTION_KEY?.trim() || runtimeFallbacks.encryptionKey,
  appMode: (process.env.APP_MODE || 'full') as 'full' | 'storefront' | 'admin',
  enableAdminRoutes: process.env.ENABLE_ADMIN_ROUTES !== 'false',
  adminPortalPath: process.env.ADMIN_PORTAL_PATH || '/admin',
};
