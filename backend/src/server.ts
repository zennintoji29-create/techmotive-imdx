import { buildApp } from './app';
import { config } from './config';
import { pool } from './db/pool';
import { runMigrations } from './db/migrate';
import { runSeed } from './db/seed';
import { startPgListener, stopPgListener } from './services/events';
import {
  expireOverdueRequests,
  startExpiryWorker,
  stopExpiryWorker,
} from './services/expiry';

async function assertNonSuperuserAppPool() {
  const { rows } = await pool.query(
    `SELECT current_user AS usr, usesuper FROM pg_user WHERE usename = current_user`
  );
  if (config.nodeEnv === 'production' && rows[0]?.usesuper) {
    throw new Error(
      `FATAL: App pool connected as superuser (${rows[0].usr}) in production. Must connect as ${config.appDbUser}.`
    );
  }
}

async function start() {
  // Idempotent migrate + seed + expiry catch-up on startup
  await runMigrations();
  await runSeed();
  await assertNonSuperuserAppPool();
  await expireOverdueRequests();

  const app = await buildApp();
  await startPgListener();
  startExpiryWorker();

  const shutdown = async () => {
    stopExpiryWorker();
    await stopPgListener();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try {
    await app.listen({ port: config.port, host: '0.0.0.0' });
    console.log(`IMDX API listening on port ${config.port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
