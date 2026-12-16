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

export const config = {
  nodeEnv,
  port: Number(process.env.PORT || 3001),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://imdx_app:imdx_app_pass@localhost:5432/imdx',
  databaseAdminUrl:
    process.env.DATABASE_ADMIN_URL ||
    process.env.DATABASE_URL ||
    'postgresql://imdx_admin:imdx_admin_pass@localhost:5432/imdx',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  daySeconds: Number(process.env.DAY_SECONDS || 86400),
  expiryPollMs: Number(process.env.EXPIRY_POLL_MS || 2000),
  allowedOrigins,
  appDbUser: process.env.APP_DB_USER || 'imdx_app',
  appDbPassword: process.env.APP_DB_PASSWORD || 'imdx_app_pass',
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
