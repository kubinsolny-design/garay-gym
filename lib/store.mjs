import { DatabaseSync } from 'node:sqlite';

export async function connect() {
  if (process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN) {
    const { createClient } = await import('@libsql/client/web');
    const remote = createClient({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
    return async (sql, ...args) => (await remote.execute({ sql, args })).rows;
  }
  if (process.env.VERCEL || !process.env.BOOKING_DB_FILE) {
    throw new Error('Booking database is not configured');
  }
  const database = new DatabaseSync(process.env.BOOKING_DB_FILE);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  return async (sql, ...args) => database.prepare(sql).all(...args);
}

export async function init() {
  const query = await connect();
  await query(`CREATE TABLE IF NOT EXISTS slots (
    id TEXT PRIMARY KEY, trainer TEXT NOT NULL, starts INTEGER NOT NULL,
    guest TEXT, email TEXT, cancel_hash TEXT, UNIQUE (trainer, starts)
  )`);
  await query(`CREATE TABLE IF NOT EXISTS login_attempts (
    bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, attempts INTEGER NOT NULL
  )`);
  return query;
}
