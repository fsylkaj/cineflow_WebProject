"""CineFlow Movie Service: TMDB search / details and LLM based recommendations."""

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import llm, tmdb

# One shared .env in the project root (does nothing when it is missing, e.g. in Docker).
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

Media = Literal["movie", "tv"]
MOVIES_PER_CATEGORY = 12


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient(timeout=15) as client:
        app.state.http = client
        yield


app = FastAPI(title="CineFlow Movie Service", version="1.0.0", lifespan=lifespan)


# Same error format as the Node.js services: {"error": "..."}
@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    return JSONResponse({"error": "Invalid request."}, status_code=400)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "movie"}


@app.get("/movies/genres")
async def genres(request: Request, media: Media = "movie"):
    return await tmdb.genres(request.app.state.http, media)


@app.get("/movies/discover")
async def discover(
    request: Request,
    media: Media = "movie",
    genres: str = Query("", pattern=r"^[0-9,]*$"),
    page: int = Query(1, ge=1, le=500),
):
    return await tmdb.discover(
        request.app.state.http, media, with_genres=genres or None, page=page, sort_by="popularity.desc"
    )


@app.get("/movies/search")
async def search(
    request: Request,
    q: str = Query(min_length=1, max_length=100),
    media: Media = "movie",
    page: int = Query(1, ge=1, le=500),
):
    return await tmdb.search(request.app.state.http, media, q, page)


@app.get("/movies/{media}/{tmdb_id}")
async def details(request: Request, media: Media, tmdb_id: int):
    return await tmdb.details(request.app.state.http, media, tmdb_id)


class RecommendationRequest(BaseModel):
    prompt: str = Field(min_length=3, max_length=500)
    exclude_ids: list[int] = Field(default_factory=list, max_length=5000)


async def _movies_for(client: httpx.AsyncClient, category: llm.Category, exclude: set[int]) -> list[dict]:
    filters = {
        "sort_by": category.sort_by,
        "vote_average.gte": category.min_rating,
        "vote_count.gte": 150,  # keeps obscure titles with three votes out
        "primary_release_date.gte": f"{category.year_from}-01-01" if category.year_from else None,
        "primary_release_date.lte": f"{category.year_to}-12-31" if category.year_to else None,
    }

    def usable(page: dict) -> list[dict]:
        return [m for m in page["results"] if m["id"] not in exclude and m["poster_path"]]

    # "," = movie has all genres. If that is too strict, "|" = any of the genres.
    movies = usable(await tmdb.discover(client, "movie", with_genres=",".join(map(str, category.genre_ids)), **filters))
    if len(movies) < 6 and len(category.genre_ids) > 1:
        movies = usable(await tmdb.discover(client, "movie", with_genres="|".join(map(str, category.genre_ids)), **filters))
    return movies[:MOVIES_PER_CATEGORY]


@app.post("/recommendations")
async def recommendations(request: Request, body: RecommendationRequest):
    client = request.app.state.http
    all_genres = await tmdb.genres(client, "movie")
    genre_names = {g["id"]: g["name"] for g in all_genres}

    categories, source = await llm.categories_for(client, body.prompt.strip(), all_genres)
    exclude = set(body.exclude_ids)
    movie_lists = await asyncio.gather(*(_movies_for(client, category, exclude) for category in categories))

    return {
        "source": source,
        "categories": [
            {
                "name": category.name,
                "explanation": category.explanation,
                "genres": [genre_names[g] for g in category.genre_ids],
                "movies": movies,
            }
            for category, movies in zip(categories, movie_lists)
            if movies
        ],
    }
