import { FastifyReply, FastifyRequest } from 'fastify';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { pool } from '../db/pool';
import { AppError } from '../errors';

export type UserRole = 'consumer' | 'owner' | 'auditor';

export interface AuthUser {
  id: number;
  username: string;
  name: string;
  role: UserRole;
  team_member: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export function verifyToken(token: string): { id: number } {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ['HS256'],
      issuer: 'imdx-console',
      audience: 'imdx-api',
    }) as { id?: number; sub?: string };
    const id = Number(decoded.id ?? decoded.sub);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid token subject.');
    }
    return { id };
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(
        401,
        'SESSION_EXPIRED',
        'Your session has expired. Please sign in again.'
      );
    }
    if (err instanceof AppError) throw err;
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or missing token.');
  }
}

export async function authenticate(
  request: FastifyRequest,
  _reply: FastifyReply
) {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const { id } = verifyToken(token);

  // Re-check user & role from DB on each request so role/account changes take effect immediately
  const { rows } = await pool.query(
    `SELECT id, username, name, role, team_member FROM users WHERE id = $1`,
    [id]
  );
  if (rows.length === 0) {
    throw new AppError(401, 'UNAUTHORIZED', 'User account no longer active.');
  }

  const row = rows[0];
  request.user = {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    team_member: row.team_member ?? null,
  };
}

export function requireRole(...roles: UserRole[]) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    if (!request.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    }
    if (!roles.includes(request.user.role)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        `Requires one of roles: ${roles.join(', ')}`
      );
    }
  };
}
