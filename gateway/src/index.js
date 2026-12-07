import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import rateLimit from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import swaggerUi from 'swagger-ui-express'
import YAML from 'yaml'

// One shared .env in the project root (ignored when it does not exist, e.g. in Docker).
try {
  process.loadEnvFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env'))
} catch {}

const PORT = Number(process.env.GATEWAY_PORT || 3000)
const JWT_SECRET = process.env.JWT_SECRET
const WATCHLIST_URL = process.env.WATCHLIST_SERVICE_URL || 'http://localhost:3001'
const MOVIE_URL = process.env.MOVIE_SERVICE_URL || 'http://localhost:8000'
if (!JWT_SECRET) {
  console.error('[gateway] JWT_SECRET is not set (see .env.example)')
  process.exit(1)
}

// The JWT lives in a cookie that JavaScript cannot read (httpOnly) and that the
// browser never attaches to cross-site requests (sameSite: strict -> no CSRF).
const COOKIE_NAME = 'cineflow_session'
const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.COOKIE_SECURE === 'true',
  path: '/',
}
const SESSION_MS = 7 * 24 * 60 * 60 * 1000

const app = express()
app.set('trust proxy', 1) // the Nginx / Vite proxy sits in front of the gateway
app.use(helmet())
app.use(express.json({ limit: '10kb' }))
app.use(cookieParser())

const limiter = (max, message) =>
  rateLimit({ windowMs: 15 * 60 * 1000, limit: max, standardHeaders: true, legacyHeaders: false, message: { error: message } })

app.use('/api', limiter(600, 'Too many requests. Please slow down.'))

// ---------- Helpers ----------

// Calls an internal service and returns { status, data }.
async function callService(url, { method = 'GET', body, userId } = {}) {
  const headers = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (userId) headers['x-user-id'] = String(userId)
  let response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    })
  } catch {
    return { status: 502, data: { error: 'A backend service is currently unavailable.' } }
  }
  const text = await response.text()
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = { error: 'Unexpected response from a backend service.' }
    }
  }
  return { status: response.status, data }
}

function send(res, { status, data }) {
  if (data === null) return res.status(status).end()
  res.status(status).json(data)
}

// Forwards everything below the mount path to "<target><prefix>/...".
function forwardTo(target, prefix) {
  return async (req, res) => {
    const hasBody = !['GET', 'HEAD', 'DELETE'].includes(req.method)
    send(res, await callService(`${target}${prefix}${req.url === '/' ? '' : req.url}`, {
      method: req.method,
      body: hasBody ? req.body ?? {} : undefined,
      userId: req.user.id,
    }))
  }
}

// The single place where the JWT is checked.
function requireAuth(req, res, next) {
  try {
    const payload = jwt.verify(req.cookies[COOKIE_NAME] ?? '', JWT_SECRET, { algorithms: ['HS256'] })
    req.user = { id: Number(payload.sub), email: payload.email, role: payload.role }
    next()
  } catch {
    res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS)
    res.status(401).json({ error: 'Please log in.' })
  }
}

// ---------- Routes ----------

const api = express.Router()

api.get('/health', (req, res) => res.json({ status: 'ok', service: 'gateway' }))

// API documentation (OpenAPI 3.1): Swagger UI at /api/v1/docs, the document at /api/v1/openapi.json
const openapi = YAML.parse(fs.readFileSync(new URL('./openapi.yaml', import.meta.url), 'utf8'))
api.get('/openapi.json', (req, res) => res.json(openapi))
api.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: openapi.info.title }))

const authLimiter = limiter(20, 'Too many attempts. Please try again in a few minutes.')

for (const action of ['register', 'login']) {
  api.post(`/auth/${action}`, authLimiter, async (req, res) => {
    const result = await callService(`${WATCHLIST_URL}/auth/${action}`, { method: 'POST', body: req.body ?? {} })
    if (result.status >= 400) return send(res, result)
    res.cookie(COOKIE_NAME, result.data.token, { ...COOKIE_OPTIONS, maxAge: SESSION_MS })
    res.status(result.status).json({ user: result.data.user })
  })
}

api.post('/auth/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS)
  res.status(204).end()
})

// Asks the watchlist service, so removed accounts and role changes are noticed.
api.get('/auth/me', requireAuth, async (req, res) => {
  const result = await callService(`${WATCHLIST_URL}/auth/me`, { userId: req.user.id })
  if (result.status === 401) res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS)
  send(res, result)
})

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin rights required.' })
  next()
}

// The watchlist service checks the role again against the database.
api.use('/admin', requireAuth, requireAdmin, forwardTo(WATCHLIST_URL, '/admin'))
api.use('/watchlist', requireAuth, forwardTo(WATCHLIST_URL, '/watchlist'))
api.use('/movies', requireAuth, forwardTo(MOVIE_URL, '/movies'))

// Orchestrates both services: titles that are already on the user's watchlist
// are left out of the AI recommendations.
api.post('/recommendations', requireAuth, limiter(40, 'Too many recommendation requests. Please try again later.'), async (req, res) => {
  const watchlist = await callService(`${WATCHLIST_URL}/watchlist`, { userId: req.user.id })
  const excludeIds = Array.isArray(watchlist.data)
    ? watchlist.data.filter((entry) => entry.media_type === 'movie').map((entry) => entry.tmdb_id)
    : []
  send(res, await callService(`${MOVIE_URL}/recommendations`, {
    method: 'POST',
    body: { prompt: req.body?.prompt, exclude_ids: excludeIds },
  }))
})

app.use('/api/v1', api)

app.use((req, res) => res.status(404).json({ error: 'Not found.' }))
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' })
  console.error('[gateway]', err)
  res.status(500).json({ error: 'Internal server error.' })
})

app.listen(PORT, () => console.log(`[gateway] listening on port ${PORT}`))
