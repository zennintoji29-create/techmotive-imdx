import { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db/pool';
import { config } from '../config';
import { AppError } from '../errors';
import { authenticate, AuthUser } from '../middleware/auth';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export async function authRoutes(app: FastifyInstance) {
  app.post(
    '/auth/login',
    {
      config: {
        rateLimit: {
          max: 15,
          timeWindow: '1 minute',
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

      if (rows.length === 0) {
        throw new AppError(
          401,
          'INVALID_CREDENTIALS',
          'Invalid username or password.'
        );
      }

      const row = rows[0];
      const valid = await bcrypt.compare(password, row.password_hash);
      if (!valid) {
        throw new AppError(
          401,
          'INVALID_CREDENTIALS',
          'Invalid username or password.'
        );
      }

      const payload: AuthUser = {
        id: row.id,
        username: row.username,
        name: row.name,
        role: row.role,
        team_member: row.team_member,
      };

      const token = jwt.sign(payload, config.jwtSecret, {
        expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
      });

      return reply.send({ token, user: payload });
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
