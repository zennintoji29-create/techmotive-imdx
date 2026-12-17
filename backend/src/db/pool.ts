import { Pool, PoolClient } from 'pg';
import { config } from '../config';

let activeAppConnectionString = config.databaseUrl;

export let pool = new Pool({
  connectionString: activeAppConnectionString,
  max: 20,
});

export const adminPool = new Pool({
  connectionString: config.databaseAdminUrl,
  max: 5,
});

export function getAppConnectionString(): string {
  return activeAppConnectionString;
}

export function useAdminUrlForAppPool(): void {
  if (activeAppConnectionString === config.databaseAdminUrl) return;
  activeAppConnectionString = config.databaseAdminUrl;
  const oldPool = pool;
  pool = new Pool({
    connectionString: activeAppConnectionString,
    max: 20,
  });
  oldPool.end().catch(() => {});
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
