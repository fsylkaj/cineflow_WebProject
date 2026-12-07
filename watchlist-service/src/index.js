import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import swaggerUi from 'swagger-ui-express'
import YAML from 'yaml'
import { initDb, query, closeDb } from './db.js'

// One shared .env in the project root (ignored when it does not exist, e.g. in Docker).
try {
  process.loadEnvFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env'))
} catch {}

const PORT = Number(process.env.WATCHLIST_PORT || 3001)
const JWT_SECRET = process.env.JWT_SECRET
if (!JWT_SECRET) {
  console.error('[watchlist] JWT_SECRET is not set (see .env.example)')
  process.exit(1)
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Compared against when the email is unknown, so both cases take equally long.
const DUMMY_HASH = bcrypt.hashSync('cineflow-dummy-password', 12)

const app = express()
app.use(express.json({ limit: '10kb' }))

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'watchlist' }))

// API documentation (OpenAPI 3.1): Swagger UI at /docs, the document at /openapi.json
const openapi = YAML.parse(fs.readFileSync(new URL('./openapi.yaml', import.meta.url), 'utf8'))
app.get('/openapi.json', (req, res) => res.json(openapi))
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: openapi.info.title }))

// ---------- Auth ----------

function issueToken(user) {
  return jwt.sign({ email: user.email, role: user.role }, JWT_SECRET, { subject: String(user.id), expiresIn: '7d' })
}

function readCredentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  return { email, password }
}

// Creates a normal user. Returns { user } or { status, error }.
async function createUser({ email, password }) {
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { status: 400, error: 'Please enter a valid email address.' }
  }
  // bcrypt only looks at the first 72 bytes
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    return { status: 400, error: 'The password must have between 8 and 72 characters.' }
  }
  const passwordHash = await bcrypt.hash(password, 12)
  try {
    const { rows } = await query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, role, created_at',
      [email, passwordHash],
    )
    return { user: rows[0] }
  } catch (err) {
    if (err.code === '23505') return { status: 409, error: 'An account with this email already exists.' }
    throw err
  }
}

const publicUser = (user) => ({ id: user.id, email: user.email, role: user.role })

app.post('/auth/register', async (req, res) => {
  const { user, status, error } = await createUser(readCredentials(req.body))
  if (error) return res.status(status).json({ error })
  res.status(201).json({ token: issueToken(user), user: publicUser(user) })
})

app.post('/auth/login', async (req, res) => {
  const { email, password } = readCredentials(req.body)
  const { rows } = await query('SELECT id, email, role, password_hash FROM users WHERE email = $1', [email])
  const user = rows[0]
  const valid = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH)
  if (!user || !valid) {
    return res.status(401).json({ error: 'Invalid email or password.' })
  }
  res.json({ token: issueToken(user), user: publicUser(user) })
})

// The gateway has already verified the JWT and passes the user id on. The user
// is looked up again here, so a removed account stops working immediately and
// the role always comes from the database, not from an old token.
async function requireUser(req, res, next) {
  const userId = Number(req.get('x-user-id'))
  const { rows } = Number.isInteger(userId) && userId > 0
    ? await query('SELECT id, email, role FROM users WHERE id = $1', [userId])
    : { rows: [] }
  if (!rows.length) return res.status(401).json({ error: 'Not authenticated.' })
  req.user = rows[0]
  req.userId = rows[0].id
  next()
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin rights required.' })
  next()
}

app.get('/auth/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }))

// ---------- Admin: manage users ----------

app.get('/admin/users', requireUser, requireAdmin, async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.email, u.role, u.created_at, count(w.id)::int AS watchlist_count
       FROM users u LEFT JOIN watchlist_entries w ON w.user_id = u.id
      GROUP BY u.id ORDER BY u.role, u.email`,
  )
  res.json(rows)
})

app.post('/admin/users', requireUser, requireAdmin, async (req, res) => {
  const { user, status, error } = await createUser(readCredentials(req.body))
  if (error) return res.status(status).json({ error })
  res.status(201).json({ ...user, watchlist_count: 0 })
})

app.delete('/admin/users/:id', requireUser, requireAdmin, async (req, res) => {
  // Admin accounts (including your own) cannot be removed, so nobody gets locked out.
  const { rowCount } = await query("DELETE FROM users WHERE id = $1 AND role <> 'admin'", [Number(req.params.id) || 0])
  if (!rowCount) return res.status(404).json({ error: 'User not found or an admin account.' })
  res.status(204).end()
})

// ---------- Watchlist ----------

const ENTRY_COLUMNS = 'id, tmdb_id, media_type, title, poster_path, status, watched_at, rating, added_at'

app.get('/watchlist', requireUser, async (req, res) => {
  const { status } = req.query
  const params = [req.userId]
  let sql = `SELECT ${ENTRY_COLUMNS} FROM watchlist_entries WHERE user_id = $1`
  if (status === 'planned' || status === 'watched') {
    params.push(status)
    sql += ' AND status = $2'
  }
  const { rows } = await query(`${sql} ORDER BY added_at DESC`, params)
  res.json(rows)
})

app.get('/watchlist/stats', requireUser, async (req, res) => {
  const { rows } = await query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE status = 'watched')::int AS watched,
            count(*) FILTER (WHERE status = 'planned')::int AS planned
       FROM watchlist_entries WHERE user_id = $1`,
    [req.userId],
  )
  res.json(rows[0])
})

app.post('/watchlist', requireUser, async (req, res) => {
  const { tmdb_id, title, poster_path } = req.body ?? {}
  const mediaType = req.body?.media_type === 'tv' ? 'tv' : 'movie'
  if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'tmdb_id and title are required.' })
  }
  try {
    const { rows } = await query(
      `INSERT INTO watchlist_entries (user_id, tmdb_id, media_type, title, poster_path)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${ENTRY_COLUMNS}`,
      [req.userId, tmdb_id, mediaType, title.trim().slice(0, 300), typeof poster_path === 'string' ? poster_path : null],
    )
    res.status(201).json(rows[0])
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'This title is already on your watchlist.' })
    }
    throw err
  }
})

app.patch('/watchlist/:id', requireUser, async (req, res) => {
  const { status, rating } = req.body ?? {}
  const sets = []
  const params = []

  if (status !== undefined) {
    if (status !== 'planned' && status !== 'watched') {
      return res.status(400).json({ error: 'status must be "planned" or "watched".' })
    }
    params.push(status)
    sets.push(`status = $${params.length}`)
    // Setting a movie back to "planned" also clears the date and the rating.
    sets.push(status === 'watched' ? 'watched_at = COALESCE(watched_at, now())' : 'watched_at = NULL, rating = NULL')
  }
  if (rating !== undefined && status !== 'planned') {
    if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) {
      return res.status(400).json({ error: 'rating must be a whole number from 1 to 5.' })
    }
    params.push(rating)
    sets.push(`rating = $${params.length}`)
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' })

  params.push(Number(req.params.id) || 0, req.userId)
  const { rows } = await query(
    `UPDATE watchlist_entries SET ${sets.join(', ')}
      WHERE id = $${params.length - 1} AND user_id = $${params.length}
      RETURNING ${ENTRY_COLUMNS}`,
    params,
  )
  if (!rows.length) return res.status(404).json({ error: 'Watchlist entry not found.' })
  res.json(rows[0])
})

app.delete('/watchlist/:id', requireUser, async (req, res) => {
  const { rowCount } = await query('DELETE FROM watchlist_entries WHERE id = $1 AND user_id = $2', [
    Number(req.params.id) || 0,
    req.userId,
  ])
  if (!rowCount) return res.status(404).json({ error: 'Watchlist entry not found.' })
  res.status(204).end()
})

// ---------- Errors / startup ----------

app.use((req, res) => res.status(404).json({ error: 'Not found.' }))
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' })
  console.error('[watchlist]', err)
  res.status(500).json({ error: 'Internal server error.' })
})

// The default admin account exists from the first start on.
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || 'admin@cineflow.es').trim().toLowerCase()
  const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD || 'admin12345678', 12)
  await query(
    "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin') ON CONFLICT (email) DO NOTHING",
    [email, passwordHash],
  )
}

await initDb()
await seedAdmin()
const server = app.listen(PORT, () => console.log(`[watchlist] listening on port ${PORT}`))

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    server.close()
    await closeDb()
    process.exit(0)
  })
}
