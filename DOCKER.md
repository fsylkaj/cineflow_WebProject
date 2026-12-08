# Docker commands for CineFlow

Start Docker Desktop first, then run all commands in the project folder (the one with
`docker-compose.yml`). The `.env` file with your keys must exist there too.

## The essentials

| What | Command |
| ---- | ------- |
| Start, including all code changes | `docker compose up --build -d` |
| Stop (data is kept) | `docker compose down` |
| Show which containers are running | `docker compose ps` |
| Show the logs (leave with `Ctrl + C`) | `docker compose logs -f` |

After starting:

- Website: http://localhost:8080
- API documentation: http://localhost:8080/api/v1/docs/

## When do I need which command?

| Situation | Command |
| --------- | ------- |
| I changed code | `docker compose up --build -d` |
| I changed `.env` | `docker compose up -d` |
| I changed nothing and just want to start | `docker compose up -d` |
| One service is stuck | `docker compose restart gateway` |
| I want the logs of one service only | `docker compose logs -f movie-service` |

Service names: `client`, `gateway`, `watchlist-service`, `movie-service`, `postgres`

## Database

Open the database (leave with `\q`):

```bash
docker compose exec postgres psql -U cineflow
```

Show all users:

```bash
docker compose exec postgres psql -U cineflow -c "SELECT id, email, role, created_at FROM users;"
```

## Clean up

Remove old, unused images of all Docker projects to free disk space:

```bash
docker image prune
```

**Careful:** this deletes the database with all users and watchlists. The admin account is created again
on the next start.

```bash
docker compose down -v
```
