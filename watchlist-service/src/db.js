import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const serviceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- databases created before the admin panel existed
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'));

CREATE TABLE IF NOT EXISTS watchlist_entries (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tmdb_id     INTEGER NOT NULL,
  media_type  TEXT NOT NULL DEFAULT 'movie' CHECK (media_type IN ('movie', 'tv')),
  title       TEXT NOT NULL,
  poster_path TEXT,
  status      TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'watched')),
  watched_at  TIMESTAMPTZ,
  rating      SMALLINT CHECK (rating BETWEEN 1 AND 5),
  added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, tmdb_id, media_type)
);
`

let pool
let embedded

// Local development without Docker: run a real PostgreSQL from the
// "embedded-postgres" package. In Docker Compose DATABASE_URL is always set.
async function startEmbeddedPostgres() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres')
  const databaseDir = path.join(serviceRoot, '.pgdata')
  const port = Number(process.env.EMBEDDED_PG_PORT || 5433)
  const isNew = !fs.existsSync(path.join(databaseDir, 'PG_VERSION'))
  const url = `postgres://cineflow:cineflow@localhost:${port}/cineflow`

  // Still running from a previous start (e.g. the dev process was killed)? Use it.
  if (await isReachable(url)) {
    console.log(`[watchlist] using the PostgreSQL that is already running on port ${port}`)
    return url
  }

  embedded = new EmbeddedPostgres({
    databaseDir,
    user: 'cineflow',
    password: 'cineflow',
    port,
    persistent: true,
    onLog: () => {},
  })
  try {
    if (isNew) await embedded.initialise()
    await embedded.start()
    if (isNew) await embedded.createDatabase('cineflow')
  } catch (err) {
    throw new Error(`Embedded PostgreSQL could not be started on port ${port} (data: ${databaseDir}).`, { cause: err })
  }
  console.log(`[watchlist] embedded PostgreSQL running on port ${port}`)
  return url
}

async function isReachable(connectionString) {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 1500 })
  try {
    await client.connect()
    await client.end()
    return true
  } catch {
    return false
  }
}

export async function initDb() {
  const connectionString = process.env.DATABASE_URL || (await startEmbeddedPostgres())
  pool = new pg.Pool({ connectionString })
  await pool.query(SCHEMA)
}

export function query(text, params) {
  return pool.query(text, params)
}

export async function closeDb() {
  await pool?.end()
  await embedded?.stop()
}
