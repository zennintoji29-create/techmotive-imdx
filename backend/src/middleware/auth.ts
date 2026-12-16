import { FastifyReply, FastifyRequest } from 'fastify';
import jwt from 'jsonwebtoken';
import { config } from '../config';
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

export function verifyToken(token: string): AuthUser {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as AuthUser;
    return {
      id: decoded.id,
      username: decoded.username,
      name: decoded.name,
      role: decoded.role,
      team_member: decoded.team_member ?? null,
    };
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(
        401,
        'SESSION_EXPIRED',
        'Your session has expired. Please sign in again.'
      );
    }
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or missing token.');
  }
}

export async function authenticate(
  request: FastifyRequest,
  _reply: FastifyReply
) {
  const authHeader = request.headers.authorization;
  let token: string | undefined;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (
    typeof (request.query as Record<string, unknown>)?.token === 'string'
  ) {
    // EventSource cannot set Authorization headers, so SSE accepts ?token=
    token = (request.query as Record<string, string>).token;
  }

  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  request.user = verifyToken(token);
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
