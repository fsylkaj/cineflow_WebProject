"""Thin async client for the TMDB REST API. The key never leaves the server."""

import os

import httpx
from fastapi import HTTPException

BASE_URL = "https://api.themoviedb.org/3"

_genre_cache: dict[str, list[dict]] = {}


def _auth() -> tuple[dict, dict]:
    """Returns (headers, params). Supports the v3 API key and the v4 read access token."""
    key = os.getenv("TMDB_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "TMDB_API_KEY is not configured on the server (see .env.example).")
    if key.startswith("eyJ"):
        return {"Authorization": f"Bearer {key}"}, {}
    return {}, {"api_key": key}


async def get(client: httpx.AsyncClient, path: str, **params) -> dict:
    headers, auth_params = _auth()
    query = {k: v for k, v in params.items() if v is not None} | auth_params
    try:
        response = await client.get(f"{BASE_URL}{path}", params=query, headers=headers)
    except httpx.HTTPError:
        raise HTTPException(502, "TMDB could not be reached.")
    if response.status_code == 404:
        raise HTTPException(404, "This title was not found on TMDB.")
    if response.status_code == 401:
        raise HTTPException(503, "TMDB rejected the configured API key.")
    if response.status_code >= 400:
        raise HTTPException(502, "TMDB returned an error.")
    return response.json()


def summarize(item: dict, media: str) -> dict:
    """The fields the client needs to show a movie card."""
    date = item.get("release_date") or item.get("first_air_date") or ""
    return {
        "id": item["id"],
        "media_type": media,
        "title": item.get("title") or item.get("name") or "Untitled",
        "year": date[:4] or None,
        "poster_path": item.get("poster_path"),
        "overview": item.get("overview") or "",
        "vote_average": item.get("vote_average"),
    }


def page_of(data: dict, media: str) -> dict:
    return {
        "page": data.get("page", 1),
        # TMDB only serves the first 500 pages
        "total_pages": min(data.get("total_pages", 1), 500),
        "total_results": data.get("total_results", 0),
        "results": [summarize(item, media) for item in data.get("results", [])],
    }


async def genres(client: httpx.AsyncClient, media: str) -> list[dict]:
    if media not in _genre_cache:
        data = await get(client, f"/genre/{media}/list", language="en")
        _genre_cache[media] = data.get("genres", [])
    return _genre_cache[media]


async def discover(client: httpx.AsyncClient, media: str, **filters) -> dict:
    data = await get(client, f"/discover/{media}", include_adult="false", language="en-US", **filters)
    return page_of(data, media)


async def search(client: httpx.AsyncClient, media: str, q: str, page: int) -> dict:
    data = await get(client, f"/search/{media}", query=q, page=page, include_adult="false", language="en-US")
    return page_of(data, media)


async def details(client: httpx.AsyncClient, media: str, tmdb_id: int) -> dict:
    data = await get(client, f"/{media}/{tmdb_id}", language="en-US", append_to_response="watch/providers,similar")
    region = os.getenv("TMDB_REGION", "AT").upper()
    offers = data.get("watch/providers", {}).get("results", {}).get(region, {})

    providers: dict[int, dict] = {}
    for offer_type, label in (("flatrate", "subscription"), ("free", "free"), ("ads", "with ads"), ("rent", "rent"), ("buy", "buy")):
        for provider in offers.get(offer_type, []):
            entry = providers.setdefault(
                provider["provider_id"],
                {"id": provider["provider_id"], "name": provider["provider_name"], "logo_path": provider.get("logo_path"), "types": []},
            )
            entry["types"].append(label)

    return summarize(data, media) | {
        "genres": data.get("genres", []),
        "tagline": data.get("tagline") or "",
        "runtime": data.get("runtime"),
        "number_of_seasons": data.get("number_of_seasons"),
        "number_of_episodes": data.get("number_of_episodes"),
        "providers": list(providers.values()),
        "providers_link": offers.get("link"),
        "region": region,
        "similar": [summarize(item, media) for item in data.get("similar", {}).get("results", []) if item.get("poster_path")][:12],
    }
