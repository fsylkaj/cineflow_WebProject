# CineFlow

Discover movies and series, get AI powered suggestions for your mood and keep a personal watchlist.

## Architecture

```
                Web Client (SPA)            frontend/           Vue 3, Vite, Materialize CSS
                      | REST
                 API Gateway                gateway/            Node.js, Express - JWT check, routing
               /             \
   Watchlist Service      Movie Service
   watchlist-service/     movie-service/
   Node.js, Express       Python, FastAPI
   users, auth, list      search and recommend
          |                 /         \
      PostgreSQL        TMDB API     LLM API (Gemini)
```

- The **web client** only talks to the gateway (`/api/v1/...`).
- The **gateway** is the single entry point. It checks the JWT once, passes the user id on to the
  services (`X-User-Id` header) and combines both services for the recommendations
  (titles already on the watchlist are left out).
- The **watchlist service** owns users and watchlist entries in PostgreSQL. It hashes passwords with
  bcrypt and signs the JWT.
- The **movie service** is the only part that knows the TMDB and Gemini keys.

### Secure login

- Passwords are stored as bcrypt hashes only.
- After login the JWT is put into a cookie that is `HttpOnly` (JavaScript cannot read it, so XSS cannot
  steal it) and `SameSite=Strict` (never sent with cross-site requests, so no CSRF). Nothing is kept in
  `localStorage`. Set `COOKIE_SECURE=true` when the site runs behind HTTPS.
- Login and registration are rate limited at the gateway.

### Admin panel

On its first start the watchlist service creates a default admin account (`ADMIN_EMAIL` /
`ADMIN_PASSWORD` in `.env`, default `admin@cineflow.es` / `admin12345678`). When this user is logged in,
the navigation shows an additional *Adminpanel* entry where users can be added and removed. Removing a
user also deletes their watchlist. Admin accounts cannot be removed. The role is checked in the gateway
(JWT) and again in the watchlist service (database). Change the default password before a real
deployment.

### AI feature

1. The user describes interests and mood on the *Recommend* page.
2. The movie service sends that text together with the TMDB genre list to the LLM and asks for
   4 to 6 categories as JSON (name, explanation, genres, year range, minimum rating).
3. Pydantic validates the answer. Every category becomes a TMDB `/discover/movie` query, so every
   movie really exists.
4. The client shows the categories as chips that work as filters, each with a row of movies.

LLM answers are cached per prompt for one hour. If no Gemini key is set or the LLM fails, a simple
keyword matcher is used instead and the page says so.

## Setup

1. Copy `.env.example` to `.env` and fill in
   - `TMDB_API_KEY` - https://www.themoviedb.org/settings/api (API key or read access token)
   - `GEMINI_API_KEY` - https://aistudio.google.com/apikey
   - `JWT_SECRET` - any long random string

### Run locally (Node.js 22+ and Python 3.11+)

```bash
npm run setup
```

```bash
npm run dev
```

Open http://localhost:5173. Without `DATABASE_URL` the watchlist service starts its own embedded
PostgreSQL (data in `watchlist-service/.pgdata`).

| Part              | Port |
| ----------------- | ---- |
| Web client (Vite) | 5173 |
| API Gateway       | 3000 |
| Watchlist Service | 3001 |
| Movie Service     | 8000 (OpenAPI docs: http://localhost:8000/docs) |
| PostgreSQL        | 5433 |

### Run with Docker Compose

```bash
docker compose up --build
```

Open http://localhost:8080. Only the client container is published; gateway, services and database
stay on the private network.

## API (through the gateway, all under `/api/v1`)

| Method | Path | Description |
| ------ | ---- | ----------- |
| POST | `/auth/register`, `/auth/login` | `{ email, password }`, sets the session cookie |
| POST | `/auth/logout` | clears the cookie |
| GET | `/auth/me` | current user |
| GET | `/movies/genres?media=movie\|tv` | genre list |
| GET | `/movies/discover?media=&genres=28,35&page=` | popular titles, filtered by genres |
| GET | `/movies/search?media=&q=&page=` | search by title |
| GET | `/movies/{movie\|tv}/{id}` | details, streaming providers, similar titles |
| POST | `/recommendations` | `{ prompt }` -> categories with movies |
| GET | `/watchlist?status=planned\|watched` | watchlist entries |
| GET | `/watchlist/stats` | totals |
| POST | `/watchlist` | `{ tmdb_id, media_type, title, poster_path }` |
| PATCH | `/watchlist/{id}` | `{ status }` and / or `{ rating }` (1 to 5) |
| DELETE | `/watchlist/{id}` | remove an entry |
| GET | `/admin/users` | admin only: all users |
| POST | `/admin/users` | admin only: `{ email, password }` creates a user |
| DELETE | `/admin/users/{id}` | admin only: removes a user and their watchlist |

This product uses the TMDB API but is not endorsed or certified by TMDB.
