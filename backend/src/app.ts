import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { config } from './config';
import { AppError, formatError } from './errors';
import { pool } from './db/pool';
import { authRoutes } from './routes/auth';
import { datasetRoutes } from './routes/datasets';
import { requestRoutes } from './routes/requests';
import { auditRoutes } from './routes/audit';
import { impactRoutes } from './routes/impact';
import { eventRoutes } from './routes/events';

export async function buildApp() {
  const app = Fastify({
    bodyLimit: 262144,
    logger: {
      serializers: {
        req(request) {
          return {
            method: request.method,
            url: request.url.replace(
              /([?&](?:token|ticket)=)[^&]+/gi,
              '$1[REDACTED]'
            ),
            host: request.headers.host,
            remoteAddress: request.ip,
          };
        },
      },
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (
        config.nodeEnv !== 'production' &&
        config.allowedOrigins.includes('*')
      ) {
        return cb(null, true);
      }
      if (config.allowedOrigins.includes(origin)) {
        return cb(null, true);
      }
      return cb(new Error('Not allowed by CORS'), false);
    },
    credentials: true,
  });

  await app.register(rateLimit, {
    global: false,
  });

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof AppError) {
      return reply
        .status(err.statusCode)
        .send(formatError(err.code, err.message, err.details));
    }
    if (err instanceof ZodError) {
      return reply
        .status(422)
        .send(
          formatError(
            'VALIDATION_ERROR',
            'Request validation failed.',
            err.flatten()
          )
        );
    }
    if ((err as { statusCode?: number }).statusCode === 429) {
      return reply
        .status(429)
        .send(formatError('RATE_LIMITED', 'Too many requests, try again later.'));
    }

    app.log.error(err);
    return reply
      .status(500)
      .send(formatError('INTERNAL_ERROR', 'Internal server error.'));
  });

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  app.get('/config', async () => {
    return {
      day_seconds: config.daySeconds,
      server_time: new Date().toISOString(),
    };
  });

  await app.register(authRoutes);
  await app.register(datasetRoutes);
  await app.register(requestRoutes);
  await app.register(auditRoutes);
  await app.register(impactRoutes);
  await app.register(eventRoutes);

  return app;
}
