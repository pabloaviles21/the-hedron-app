import asyncio
import json
import os
import socket
import sqlite3
import subprocess
import sys
import time
from pathlib import Path
from unittest.mock import Mock

import httpx
import pytest

from backend.services import runtime as service
from backend.services.imports import write_lock

HEADERS = {"host": "127.0.0.1:8000", "origin": "http://127.0.0.1:8000"}


@pytest.fixture
def controller(monkeypatch):
    value = service.Runtime()
    value.stop = Mock()
    monkeypatch.setattr(service, "runtime", value)
    return value


def test_shutdown_requires_local_origin_and_current_session_token(client, controller):
    assert client.get("/api/runtime/status").status_code == 403
    token = client.get("/api/runtime/status", headers=HEADERS).json()["shutdown_token"]
    assert (
        client.post("/api/runtime/shutdown", headers=HEADERS, json={"token": "wrong"}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/runtime/shutdown", headers=HEADERS, json={"token": "sesión incorrecta"}
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/runtime/shutdown",
            headers={**HEADERS, "origin": "https://example.com"},
            json={"token": token},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/runtime/shutdown", headers={"host": HEADERS["host"]}, json={"token": token}
        ).status_code
        == 403
    )
    controller.stop.assert_not_called()
    result = client.post("/api/runtime/shutdown", headers=HEADERS, json={"token": token})
    assert result.status_code == 202 and controller.stopping
    controller.stop.assert_called_once()
    assert (
        client.post("/api/runtime/shutdown", headers=HEADERS, json={"token": token}).status_code
        == 202
    )
    controller.stop.assert_called_once()
    assert (
        client.post("/api/decks", json={"name": "No new writes", "format": "custom"}).status_code
        == 503
    )


def test_shutdown_refuses_active_writes_and_unmanaged_server(client, controller):
    asyncio.run(write_lock.acquire())
    try:
        result = client.post(
            "/api/runtime/shutdown", headers=HEADERS, json={"token": controller.token}
        )
        assert result.status_code == 409 and not controller.stopping
        controller.stop.assert_not_called()
    finally:
        write_lock.release()
    controller.stop = None
    assert not client.get("/api/runtime/status", headers=HEADERS).json()["can_shutdown"]
    assert (
        client.post(
            "/api/runtime/shutdown", headers=HEADERS, json={"token": controller.token}
        ).status_code
        == 503
    )


def test_server_shutdown_exits_launcher_and_reopens_saved_database():
    from backend.database import DATA

    directory = DATA / "shutdown-integration"
    directory.mkdir()
    env = dict(os.environ, MTG_DATA_DIR=str(directory), MTG_AUTO_REFRESH="0")
    root = Path(__file__).resolve().parents[2]
    with socket.socket() as available:
        available.bind(("127.0.0.1", 0))
        port = available.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    for iteration in range(2):
        process = subprocess.Popen(
            [sys.executable, "-m", "backend.serve", "--port", str(port)],
            cwd=root,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        try:
            with httpx.Client(base_url=base, timeout=2, trust_env=False) as client:
                deadline = time.monotonic() + 20
                while True:
                    try:
                        if client.get("/api/health").status_code == 200:
                            break
                    except httpx.TransportError:
                        pass
                    assert process.poll() is None, process.communicate()[1].decode(errors="replace")
                    assert time.monotonic() < deadline
                    time.sleep(0.1)
                with sqlite3.connect(directory / "collection.db") as db:
                    if iteration == 0:
                        db.execute(
                            "INSERT INTO sync_state (key, data) VALUES (?, ?)",
                            ("shutdown-fixture", json.dumps({"saved": True})),
                        )
                    else:
                        assert json.loads(
                            db.execute(
                                "SELECT data FROM sync_state WHERE key='shutdown-fixture'"
                            ).fetchone()[0]
                        ) == {"saved": True}
                token = client.get("/api/runtime/status").json()["shutdown_token"]
                assert (
                    client.post(
                        "/api/runtime/shutdown", headers={"origin": base}, json={"token": token}
                    ).status_code
                    == 202
                )
                assert process.wait(timeout=15) == 0
                with pytest.raises(httpx.TransportError):
                    client.get("/api/health")
        finally:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=10)
            process.communicate()
