# CineFlow

CineFlow is a web application for film and series enthusiasts. It brings three things together in one place:

- **Discover Movies** - search and browse films and series from TMDB, filter them by genre and see where they can be streamed in Austria.
- **AI powered suggestions** - describe your interests and mood in your own words; an LLM (Google Gemini) turns them into movie categories filled with real TMDB titles.
- **Create a Watchlist** - save titles, mark them as planned or watched, rate them from 1 to 5 stars and see how many you have watched.

This repository contains the final presentation in [`presentation/`](presentation/) and the full source code in [`src/`](src/).

The application is built as a set of microservices: a Vue single-page app, a Node.js API gateway, a Node.js watchlist service with PostgreSQL, and a Python FastAPI movie service that talks to TMDB and Gemini.

## Contents

1. [Pages](#pages)
2. [Architecture](#architecture)
3. [Services in detail](#services-in-detail)
4. [Data model](#data-model)
5. [REST API](#rest-api)
6. [Security](#security)
7. [AI recommendations](#ai-recommendations)
8. [Project structure](#project-structure)
9. [Installation and start](#installation-and-start)
10. [Configuration](#configuration)
11. [API documentation (OpenAPI 3.1)](#api-documentation-openapi-31)

## Pages

Every page except *Login* and *Sign up* requires a logged-in user. Logged-in users who open *Login* or *Sign up* are sent to *Discover*. Unknown URLs redirect to *Discover*.

| Page | URL | What you can do |
| ---- | --- | --------------- |
| Login | `/login` | Log in with email and password. Link to *Sign up*. |
| Sign up | `/signup` | Create an account (email, password, repeat password; at least 8 characters). You are logged in right away. |
| Discover | `/` | Start page. Search by title (results update while typing), switch between **Movies** and **Series**, filter by one or more **genres**, see the number of results and load more with *Show more*. Clicking a poster opens the detail page. Link to *Recommend me some movies*. |
| Recommend | `/recommend` | Describe what you are in the mood for (or pick one of the example prompts). The AI answers with 4 to 6 categories, each with an explanation and a row of movies. The category chips work as filters. Titles that are already on your watchlist are left out. If the AI is not available, a keyword matcher is used and the page says so. |
| Detail | `/title/movie/:id` and `/title/tv/:id` | Poster, title, year, genres, TMDB rating, runtime (or seasons and episodes for series), description, **Available on**: streaming, rent and buy offers in Austria (data from JustWatch via TMDB), and **Similar** titles. Button to add the title to or remove it from the watchlist. |
| Watchlist | `/watchlist` | All saved titles with poster and description. Filter **All / Planned / Watched** (with counts), search inside the list, statistic "You have watched N titles". Mark a title as watched or planned again, rate watched titles with 1 to 5 stars (clicking the current rating removes it, the watch date is shown), delete titles. |
| Adminpanel | `/admin` | Only visible for admins. Add users (email, password) and see all users with role, registration date and number of watchlist entries. Remove users (their watchlist is deleted too). Admin accounts cannot be removed. |

The navigation bar shows *Discover*, *Recommend*, *Watchlist*, *Adminpanel* (admins only) and *Logout*. Discover and Recommend keep their state (search, filters, mood text, results) when you switch pages.

## Architecture

```
                         Browser
                            |
               +------------v-------------+
               |  Web Client (SPA)        |   frontend/            Vue 3, Vite, Materialize CSS
               |  Docker: nginx :8080     |                        nginx serves the app and proxies /api
               +------------+-------------+
                            | REST /api/v1 (session cookie)
               +------------v-------------+
               |  API Gateway   :3000     |   gateway/             Node.js, Express
               |  JWT check, rate limits, |                        single entry point
               |  routing, orchestration  |
               +------+------------+------+
          REST +      |            |      + REST
       X-User-Id      |            |
      +---------------v---+    +---v------------------+
      | Watchlist Service |    | Movie Service        |   movie-service/   Python, FastAPI, httpx
      | :3001             |    | :8000                |
      | users, auth,      |    | search, details,     |
      | watchlist, admin  |    | recommendations      |
      +---------+---------+    +-----+-----------+----+
                |                    |           |
      +---------v---------+   +------v-----+ +---v----------+
      | PostgreSQL 17     |   | TMDB API   | | Gemini API   |
      | users, watchlist  |   | (external) | | (external)   |
      +-------------------+   +------------+ +--------------+
   watchlist-service/: Node.js, Express, bcrypt, pg
```

- The **web client** only talks to the gateway, always under `/api/v1/...`. It never sees a service address or an API key.
- The **API gateway** is the single entry point. It checks the session (JWT) once, applies rate limits, forwards requests to the right service and passes the user id on in the `X-User-Id` header. For recommendations it combines both services.
- The **watchlist service** owns all user data in PostgreSQL: accounts, passwords (bcrypt), roles and watchlist entries. It signs the JWT.
- The **movie service** is the only part that knows the TMDB and Gemini keys. It stores nothing permanently; movie data is always loaded live from TMDB.
- The internal services are not reachable from outside: with Docker Compose only the client container is published.

### Technologies

| Layer | Technology | Why |
| ----- | ---------- | --- |
| Client | Vue 3 (Composition API), Vite, vue-router, Materialize CSS, Material Icons | Single-page app with reusable components; reactive state updates the list instantly |
| Gateway | Node.js (22+ locally, 24 in Docker), Express 5, jsonwebtoken, cookie-parser, helmet, express-rate-limit | Non-blocking I/O for routing; one place for authentication and limits |
| Watchlist Service | Node.js, Express 5, pg, bcryptjs, embedded-postgres (local only) | Lightweight CRUD with JSON, same language as client and gateway |
| Movie Service | Python (3.11+ locally, 3.13 in Docker), FastAPI, httpx (async), Pydantic, uvicorn | Async calls to slow external APIs; Pydantic validates the LLM output |
| Database | PostgreSQL 17 | Relational data with foreign key and unique constraint |
| External | TMDB API v3, Google Gemini API | Movie data and streaming providers; LLM for categories |
| Docs | OpenAPI 3.1, Swagger UI | Interactive API documentation |
| Deployment | Docker, Docker Compose, nginx | One command starts all five containers |

### Request flow example: adding a title to the watchlist

1. The browser sends `POST /api/v1/watchlist` with the session cookie.
2. The gateway checks the JWT in the cookie, then forwards the request to the watchlist service as `POST /watchlist` with the header `X-User-Id: <id>`.
3. The watchlist service checks that the user still exists, validates the body and inserts the row. The unique constraint prevents duplicates (`409`).
4. The answer goes back through the gateway to the client, which updates the list without reloading.

## Services in detail

### Web client (`frontend/`)

- Vue 3 single-page app with vue-router (HTML5 history mode) and a small reactive store for the logged-in user and the watchlist.
- All requests go through one `fetch` wrapper (`frontend/src/api.js`). A `401` answer sends the user to the login page; errors are shown as toasts.
- Pages other than Login, Sign up and Discover are loaded lazily. If a new build was deployed while a tab was open, the router reloads the page instead of failing silently.
- Local development: Vite on port 5173 proxies `/api` to the gateway. Docker: nginx serves the built files (hashed assets are cached forever, `index.html` never) and proxies `/api` to `gateway:3000`.

### API gateway (`gateway/`)

- Verifies the JWT from the `cineflow_session` cookie (HS256) in one middleware (`requireAuth`).
- Sets the cookie after login and registration, clears it on logout or when the session is invalid.
- Forwards `/watchlist` and `/admin` to the watchlist service and `/movies` to the movie service, adding `X-User-Id`.
- `/admin` additionally requires the role `admin` in the token.
- `/recommendations` orchestrates both services: it reads the user's watchlist, then asks the movie service for recommendations without those titles.
- Rate limits per IP and 15 minutes: 600 requests in total, 20 for login and registration, 40 for recommendations (answer `429`).
- `helmet` security headers, JSON bodies limited to 10 kB, 60 s timeout for service calls, `502` when a service is down.

### Watchlist service (`watchlist-service/`)

- Registration and login: emails are normalized to lower case, passwords need 8 to 72 bytes and are hashed with bcrypt (cost 12). Login returns a JWT valid for 7 days.
- Every request with `X-User-Id` is checked against the database, so deleted users and changed roles take effect immediately.
- Watchlist CRUD with validation (`status` planned/watched, `rating` 1 to 5 or empty). Marking a title as watched stores the date; setting it back to planned clears the date and the rating. Only watched titles can be rated.
- Creates the tables on start and seeds the default admin account (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).
- Without `DATABASE_URL` it starts its own embedded PostgreSQL on port 5433 (data in `watchlist-service/.pgdata`), so no database installation is needed for local development.

### Movie service (`movie-service/`)

- Wraps the TMDB API: genres, discover (popular titles, optionally filtered by genres), search, details. Accepts a TMDB v3 API key or a v4 read access token.
- Details include genres, rating, runtime or seasons/episodes, streaming providers for the region `TMDB_REGION` (default `AT`) and similar titles.
- Generates the AI recommendations (see [AI recommendations](#ai-recommendations)).
- Uses one shared async `httpx` client; input is validated with FastAPI/Pydantic (`422` on invalid input).

## Data model

```
users                                   watchlist_entries
-------------------------------         ------------------------------------------
id             SERIAL PK        1 ---- n id           SERIAL PK
email          TEXT UNIQUE              user_id      INTEGER FK -> users(id) ON DELETE CASCADE
password_hash  TEXT                     tmdb_id      INTEGER
role           'user' | 'admin'         media_type   'movie' | 'tv'
created_at     TIMESTAMPTZ              title        TEXT
                                        poster_path  TEXT
                                        status       'planned' | 'watched'
                                        watched_at   TIMESTAMPTZ
                                        rating       SMALLINT 1..5 (optional)
                                        added_at     TIMESTAMPTZ
                                        UNIQUE (user_id, tmdb_id, media_type)
```

- One user has many watchlist entries. Deleting a user deletes their entries (`ON DELETE CASCADE`).
- A title can be on a user's list only once (unique constraint).
- Only `tmdb_id`, title and poster are stored. Everything else (description, genres, providers, ...) is loaded live from TMDB through `tmdb_id`.

## REST API

The public API is the gateway, always under `/api/v1`. All endpoints except `health`, `register`, `login` and `logout` need the session cookie; without it they answer `401`. Errors are JSON: `{ "error": "message" }`.

### Auth

| Method | Path | Body / parameters | Answer |
| ------ | ---- | ----------------- | ------ |
| GET | `/health` | - | `{ status: "ok" }` |
| POST | `/auth/register` | `{ email, password }` | `201` `{ user }`, sets the session cookie. `409` if the email exists, `400` on invalid input |
| POST | `/auth/login` | `{ email, password }` | `200` `{ user }`, sets the session cookie. `401` on wrong credentials |
| POST | `/auth/logout` | - | `204`, clears the cookie |
| GET | `/auth/me` | - | `{ user: { id, email, role } }` |

### Movies (TMDB)

| Method | Path | Body / parameters | Answer |
| ------ | ---- | ----------------- | ------ |
| GET | `/movies/genres` | `media=movie\|tv` | list of `{ id, name }` |
| GET | `/movies/discover` | `media`, `genres=28,35` (optional), `page` (1-500) | `{ page, total_pages, total_results, results[] }`, sorted by popularity |
| GET | `/movies/search` | `media`, `q` (1-100 chars), `page` | same format as discover |
| GET | `/movies/{media}/{id}` | `media` = `movie` or `tv` | details with `genres`, `runtime` or seasons/episodes, `providers[]`, `providers_link`, `similar[]` |

Every title in a list has `{ id, media_type, title, year, poster_path, overview, vote_average }`.

### Recommendations (AI)

| Method | Path | Body | Answer |
| ------ | ---- | ---- | ------ |
| POST | `/recommendations` | `{ prompt }` (3-500 chars) | `{ source: "llm" \| "keywords", categories: [{ name, explanation, genres, movies[] }] }` |

### Watchlist

| Method | Path | Body / parameters | Answer |
| ------ | ---- | ----------------- | ------ |
| GET | `/watchlist` | `status=planned\|watched` (optional) | list of entries, newest first |
| GET | `/watchlist/stats` | - | totals: all, planned, watched |
| POST | `/watchlist` | `{ tmdb_id, media_type, title, poster_path }` | `201` new entry, `409` if already on the list |
| PATCH | `/watchlist/{id}` | `{ status }` and/or `{ rating }` (1-5 or `null`) | updated entry, `404` if not yours |
| DELETE | `/watchlist/{id}` | - | `204`, `404` if not yours |

### Admin (role `admin` only, otherwise `403`)

| Method | Path | Body | Answer |
| ------ | ---- | ---- | ------ |
| GET | `/admin/users` | - | all users with `role`, `created_at` and `watchlist_count` |
| POST | `/admin/users` | `{ email, password }` | `201` new user |
| DELETE | `/admin/users/{id}` | - | `204`, removes the user and their watchlist. `404` for admin accounts |

### Internal service endpoints

The gateway calls these; they are not reachable from outside in Docker.

| Service | Endpoints |
| ------- | --------- |
| Watchlist Service `:3001` | `GET /health`, `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `GET\|POST /watchlist`, `GET /watchlist/stats`, `PATCH\|DELETE /watchlist/{id}`, `GET\|POST /admin/users`, `DELETE /admin/users/{id}` (user from `X-User-Id`) |
| Movie Service `:8000` | `GET /health`, `GET /movies/genres`, `GET /movies/discover`, `GET /movies/search`, `GET /movies/{media}/{id}`, `POST /recommendations` (`{ prompt, exclude_ids }`) |

## Security

- **Passwords** are stored only as bcrypt hashes (cost 12).
- **Session**: after login the JWT is stored in the cookie `cineflow_session`, which is
  - `HttpOnly`: JavaScript cannot read it, so an XSS attack cannot steal it,
  - `SameSite=Strict`: the browser never sends it with requests from other sites, so no CSRF,
  - `Secure` when `COOKIE_SECURE=true` (use this behind HTTPS).
  Nothing is stored in `localStorage`. The session lasts 7 days.
- **One check point**: the gateway verifies the JWT; the services are not reachable from outside.
- **Roles**: the admin role is checked in the gateway (token) and again in the watchlist service (database). The Adminpanel link is only hidden in the client; hiding is not the protection.
- **Rate limits** against brute force and abuse (see gateway), `helmet` headers, small JSON body limit.
- **Secrets** (TMDB key, Gemini key, JWT secret) are only in `.env` on the server side and never sent to the browser. `.env` is not committed.
- **Default admin**: change `ADMIN_PASSWORD` before a real deployment.

## AI recommendations

1. The user describes interests and mood on the *Recommend* page.
2. The gateway reads the user's watchlist and sends the text plus the ids of saved movies to the movie service.
3. The movie service sends the text and the TMDB genre list to Gemini and asks for 4 to 6 categories as JSON: name, short explanation, genres, year range and minimum rating.
4. Pydantic validates the answer; unknown genres are removed.
5. Every category becomes a TMDB `/discover/movie` query. Movies already on the watchlist are filtered out. Because every movie comes from TMDB, the AI cannot invent titles.
6. The client shows the categories as filter chips, each with a row of movie cards.

Reliability:
- `GEMINI_MODEL` can list several models separated by commas; if one is retired, overloaded or too slow, the next one is tried.
- If no model answers (or no key is set), a simple keyword matcher builds the categories instead, and the page shows a note.
- Answers are cached per prompt for one hour.

## Project structure

```
presentation/               final presentation (.pptx with speaker notes, .pdf)
src/
  docker-compose.yml        all five containers
  package.json              scripts to install and start everything locally
  .env.example              template for .env (secrets and settings)
  DOCKER.md                 Docker command overview
  frontend/                 Web client (Vue 3 + Vite)
    src/views/              pages: Login, Signup, Dashboard (Discover), Recommend,
                            Watchlist, MovieDetail, Admin
    src/components/         NavBar, MovieCard
    src/api.js              fetch wrapper for /api/v1
    src/store.js            logged-in user and watchlist state
    src/router.js           routes and login guard
    nginx.conf, Dockerfile  production image
  gateway/                  API Gateway (Node.js, Express)
    src/index.js            auth, routing, rate limits, orchestration
    src/openapi.yaml        OpenAPI 3.1 document of the public API
  watchlist-service/        Watchlist Service (Node.js, Express)
    src/index.js            auth, watchlist, admin endpoints
    src/db.js               PostgreSQL connection, schema, embedded PostgreSQL
    src/openapi.yaml        OpenAPI 3.1 document of the service
  movie-service/            Movie Service (Python, FastAPI)
    app/main.py             endpoints
    app/tmdb.py             TMDB client
    app/llm.py              Gemini prompt, validation, fallback, cache
```

## Installation and start

All commands run in the `src/` folder:

```bash
cd src
```

First copy `src/.env.example` to `src/.env` and fill in at least:

- `TMDB_API_KEY` - https://www.themoviedb.org/settings/api (API key or read access token)
- `GEMINI_API_KEY` - https://aistudio.google.com/apikey (optional; without it the keyword matcher is used)
- `JWT_SECRET` - any long random string

### Option 1: Docker Compose (recommended)

Requirements: Docker Desktop.

```bash
docker compose up --build
```

Open http://localhost:8080. This starts five containers: `client` (nginx, the only published port), `gateway`, `watchlist-service`, `movie-service` and `postgres` (data in the volume `cineflow_pgdata`). More commands are in [src/DOCKER.md](src/DOCKER.md).

### Option 2: Local development

Requirements: Node.js 22+ and Python 3.11+ (on Windows the `py` launcher is used).

Install all dependencies once:

```bash
npm run setup
```

Start all services together:

```bash
npm run dev
```

Open http://localhost:5173. The watchlist service starts its own embedded PostgreSQL, so no database installation is needed.

| Part | Port (local) | Port (Docker) |
| ---- | ------------ | ------------- |
| Web client | 5173 (Vite) | 8080 (nginx, published) |
| API Gateway | 3000 | internal |
| Watchlist Service | 3001 | internal |
| Movie Service | 8000 | internal |
| PostgreSQL | 5433 (embedded) | internal |

### Default login

An admin account is created on the first start: `admin@cineflow.es` / `admin12345678` (change it in `.env`). Normal accounts are created on the *Sign up* page.

## Configuration

All settings are in `src/.env` (template: `src/.env.example`).

| Variable | Used by | Meaning |
| -------- | ------- | ------- |
| `JWT_SECRET` | gateway, watchlist service | secret to sign and check the session token (required) |
| `TMDB_API_KEY` | movie service | TMDB v3 API key or v4 read access token (required) |
| `GEMINI_API_KEY` | movie service | Gemini API key (optional) |
| `GEMINI_MODEL` | movie service | one or more Gemini models, comma separated, tried in order |
| `TMDB_REGION` | movie service | country for streaming providers, default `AT` |
| `DATABASE_URL` | watchlist service | PostgreSQL connection; empty = embedded PostgreSQL (set automatically in Docker) |
| `COOKIE_SECURE` | gateway | `true` behind HTTPS |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | watchlist service | default admin account created on the first start |

## API documentation (OpenAPI 3.1)

| Service | Swagger UI (local) | Swagger UI (Docker) | Specification |
| ------- | ------------------ | ------------------- | ------------- |
| API Gateway (complete public API) | http://localhost:5173/api/v1/docs/ | http://localhost:8080/api/v1/docs/ | `gateway/src/openapi.yaml` |
| Watchlist Service (internal) | http://localhost:3001/docs/ | not published | `watchlist-service/src/openapi.yaml` |
| Movie Service (internal) | http://localhost:8000/docs | not published | generated by FastAPI |

All specification paths are relative to `src/`. The documents are also available as JSON at `/api/v1/openapi.json` (gateway) and `/openapi.json` (services). In the gateway's Swagger UI, call `POST /auth/login` first; the browser then sends the session cookie with all further requests.

---

CineFlow uses the TMDB API but is not endorsed or certified by TMDB.
