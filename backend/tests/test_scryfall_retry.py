import asyncio

import httpx
import pytest

from backend.services.scryfall import Scryfall


def test_rate_limit_respects_retry_after(monkeypatch):
    sleeps, calls = [], []

    async def sleep(seconds):
        sleeps.append(seconds)

    async def response(request):
        calls.append(request)
        if len(calls) == 1:
            return httpx.Response(429, headers={"Retry-After": "2"})
        return httpx.Response(200, json={"data": []})

    monkeypatch.setattr(asyncio, "sleep", sleep)

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(response)) as client:
            assert await Scryfall().request("/cards/collection", identifiers=[], client=client) == {
                "data": []
            }

    asyncio.run(scenario())
    assert 2.1 in sleeps and len(calls) == 2


def test_long_rate_limit_stops_without_repeated_requests(monkeypatch):
    calls = []

    async def sleep(seconds):
        pass

    async def response(request):
        calls.append(request)
        return httpx.Response(429, headers={"Retry-After": "120"})

    monkeypatch.setattr(asyncio, "sleep", sleep)

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(response)) as client:
            with pytest.raises(ValueError, match="pausa larga"):
                await Scryfall().request("/cards/collection", identifiers=[], client=client)

    asyncio.run(scenario())
    assert len(calls) == 1
