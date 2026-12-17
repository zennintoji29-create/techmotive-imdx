import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const DEFAULT_DEV_JWT_SECRET = 'dev-only-change-in-production-min-32-chars';
const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || DEFAULT_DEV_JWT_SECRET;

if (
  nodeEnv === 'production' &&
  (!process.env.JWT_SECRET || jwtSecret === DEFAULT_DEV_JWT_SECRET)
) {
  throw new Error(
    'FATAL: JWT_SECRET must be explicitly set to a strong secret when NODE_ENV=production.'
  );
}

const rawOrigins =
  process.env.ALLOWED_ORIGINS ||
  process.env.CORS_ORIGIN ||
  'http://localhost:5173';

const allowedOrigins = rawOrigins
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (nodeEnv === 'production' && allowedOrigins.includes('*')) {
  throw new Error(
    'FATAL: Wildcard (*) ALLOWED_ORIGINS is not permitted when NODE_ENV=production.'
  );
}

const appDbUser = process.env.APP_DB_USER || 'imdx_app';
const appDbPassword = process.env.APP_DB_PASSWORD || 'imdx_app_pass';

// Admin URL: DATABASE_ADMIN_URL (local/legacy) or DATABASE_URL (Render / Docker Compose)
const databaseAdminUrl =
  process.env.DATABASE_ADMIN_URL ||
  process.env.DATABASE_URL ||
  'postgresql://imdx_admin:imdx_admin_pass@localhost:5432/imdx';

function deriveAppDatabaseUrl(adminUrl: string, user: string, pass: string): string {
  const parsed = new URL(adminUrl);
  parsed.username = user;
  parsed.password = pass;
  return parsed.toString();
}

// App URL: explicit APP_DATABASE_URL, or derived from DATABASE_URL using APP_DB_USER/APP_DB_PASSWORD
const databaseUrl =
  process.env.APP_DATABASE_URL ||
  deriveAppDatabaseUrl(databaseAdminUrl, appDbUser, appDbPassword);

export const config = {
  nodeEnv,
  port: Number(process.env.PORT || 3001),
  databaseUrl,
  databaseAdminUrl,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  daySeconds: Number(process.env.DAY_SECONDS || 86400),
  expiryPollMs: Number(process.env.EXPIRY_POLL_MS || 2000),
  allowedOrigins,
  appDbUser,
  appDbPassword,
  redisUrl: process.env.REDIS_URL || '',
  graphJsonPath:
    process.env.GRAPH_JSON_PATH ||
    path.resolve(process.cwd(), '../Track2_Fullstack_Frontend/graph.json'),
};

export function isOriginAllowed(origin: string | undefined): string | null {
  if (!origin) return null;
  if (config.nodeEnv !== 'production' && config.allowedOrigins.includes('*')) {
    return origin;
  }
  return config.allowedOrigins.includes(origin) ? origin : null;
}
