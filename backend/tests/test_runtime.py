import os
import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest

from backend.services.instance import single_instance


def test_single_process_lock():
    with single_instance():
        with pytest.raises(RuntimeError):
            with single_instance():
                pass


def test_fresh_migration_and_reopen(tmp_path):
    # Keep DB files under the project's writable data directory on Windows sandboxes.
    from backend.database import DATA

    directory = DATA / "migration-test"
    directory.mkdir(exist_ok=True)
    env = dict(os.environ, MTG_DATA_DIR=str(directory))
    root = Path(__file__).resolve().parents[2]
    script = "from fastapi.testclient import TestClient; from backend.main import app; c=TestClient(app); ctx=c.__enter__(); print(c.get('/api/health').status_code); c.__exit__(None,None,None)"
    for _ in range(2):
        result = subprocess.run(
            [sys.executable, "-c", script],
            cwd=root,
            env=env,
            capture_output=True,
            text=True,
            timeout=20,
        )
        assert result.returncode == 0, result.stderr
        assert "200" in result.stdout
    with sqlite3.connect(directory / "collection.db") as db:
        assert db.execute("select version_num from alembic_version").fetchone()[0] == "0006"
