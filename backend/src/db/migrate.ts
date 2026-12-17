import fs from 'fs';
import path from 'path';
import { adminPool, useAdminUrlForAppPool } from './pool';
import { config } from '../config';

export async function runMigrations() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');

  const client = await adminPool.connect();
  try {
    // Serialize concurrent migrations across processes (e.g. API startup + test runner)
    await client.query('SELECT pg_advisory_lock(847291)');
    await client.query(sql);

    // Create restricted app role if it does not exist and lock down audit_events grants
    const appUser = config.appDbUser.replace(/[^a-zA-Z0-9_]/g, '');
    const appPass = config.appDbPassword.replace(/'/g, "''");

    try {
      await client.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${appUser}') THEN
            CREATE ROLE ${appUser} LOGIN PASSWORD '${appPass}';
          ELSE
            ALTER ROLE ${appUser} WITH LOGIN PASSWORD '${appPass}';
          END IF;
        END
        $$;
      `);

      await client.query(`GRANT USAGE ON SCHEMA public TO ${appUser};`);
      await client.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON users, datasets, lineage_edges, access_requests TO ${appUser};`
      );
      await client.query(
        `GRANT USAGE, SELECT ON SEQUENCE users_id_seq, access_requests_id_seq TO ${appUser};`
      );

      // Explicitly grant ONLY SELECT and INSERT on audit_events (no UPDATE/DELETE/TRUNCATE)
      await client.query(`REVOKE ALL ON audit_events FROM ${appUser};`);
      await client.query(`GRANT SELECT, INSERT ON audit_events TO ${appUser};`);
      await client.query(
        `GRANT USAGE, SELECT ON SEQUENCE audit_events_id_seq TO ${appUser};`
      );

      console.log('Migrations applied and restricted DB role configured.');
    } catch (err: unknown) {
      const pgCode = (err as { code?: string } | null)?.code;
      if (pgCode === '42501') {
        console.warn(
          'Managed DB does not permit creating/altering app role; using DATABASE_URL (non-superuser) for app pool. Append-only audit_events triggers remain enforced.'
        );
        useAdminUrlForAppPool();
      } else {
        throw err;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(847291)').catch(() => {});
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
