import { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db/pool';
import { config } from '../config';
import { AppError } from '../errors';
import { authenticate, AuthUser } from '../middleware/auth';

const loginSchema = z
  .object({
    username: z.string().min(1).max(64),
    password: z.string().min(1).max(128),
  })
  .strict();

// Dummy hash for constant-time comparison when username does not exist
const DUMMY_BCRYPT_HASH =
  '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

export async function authRoutes(app: FastifyInstance) {
  app.post(
    '/auth/login',
    {
      config: {
        rateLimit: {
          max: 15,
          timeWindow: '1 minute',
          keyGenerator: (req) => {
            const body = req.body as { username?: string } | undefined;
            const uname =
              typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
            return `${req.ip}:${uname}`;
          },
        },
      },
    },
    async (request, reply) => {
      const { username, password } = loginSchema.parse(request.body);

      const { rows } = await pool.query(
        `SELECT id, username, name, password_hash, role, team_member
         FROM users WHERE username = $1`,
        [username]
      );

      const row = rows[0];
      const hashToCheck = row ? row.password_hash : DUMMY_BCRYPT_HASH;
      const valid = await bcrypt.compare(password, hashToCheck);

      if (!row || !valid) {
        throw new AppError(
          401,
          'INVALID_CREDENTIALS',
          'Invalid username or password.'
        );
      }

      const user: AuthUser = {
        id: row.id,
        username: row.username,
        name: row.name,
        role: row.role,
        team_member: row.team_member,
      };

      const token = jwt.sign({ id: user.id }, config.jwtSecret, {
        algorithm: 'HS256',
        issuer: 'imdx-console',
        audience: 'imdx-api',
        expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
      });

      return reply.send({ token, user });
    }
  );

  app.get(
    '/auth/me',
    { preHandler: [authenticate] },
    async (request) => {
      return { user: request.user };
    }
  );
}
