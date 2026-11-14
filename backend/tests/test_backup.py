import json
import shutil
import sqlite3
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from backend.backup import create_backup, prune_backups, retained_backups, verify


def test_backup_includes_wal_and_archived_imports(tmp_path):
    data = tmp_path / "data"
    data.mkdir()
    output = tmp_path / "output"
    output.mkdir()
    imports = data / "imports"
    imports.mkdir()
    (imports / "source.csv").write_text("name,quantity\nForest,20\n")
    (data / "private.env").write_text("SECRET=never-copy")
    with sqlite3.connect(data / "collection.db") as active:
        active.execute("PRAGMA journal_mode=WAL")
        active.execute("CREATE TABLE cards (name TEXT)")
        active.execute("INSERT INTO cards VALUES ('Forest')")
        active.commit()
        archive = create_backup(data, output)
        manifest = verify(archive)
        assert set(manifest["files"]) == {"collection.db", "imports/source.csv"}
        with zipfile.ZipFile(archive) as bundle:
            recovered = tmp_path / "recovered.db"
            recovered.write_bytes(bundle.read("collection.db"))
        with sqlite3.connect(recovered) as db:
            assert db.execute("SELECT name FROM cards").fetchall() == [("Forest",)]
        assert active.execute("SELECT count(*) FROM cards").fetchone() == (1,)
    assert not list(output.glob("*.partial"))


def test_verify_rejects_tampering_and_path_escape(tmp_path):
    for name, checksum in [("collection.db", "wrong"), ("../outside", "wrong")]:
        archive = tmp_path / "corrupt.zip"
        files = {"collection.db": "wrong", name: checksum}
        with zipfile.ZipFile(archive, "w") as bundle:
            bundle.writestr("manifest.json", json.dumps({"format": 1, "files": files}))
            for member in files:
                bundle.writestr(member, b"invalid")
        with pytest.raises(ValueError):
            verify(archive)
    assert not (tmp_path / "outside").exists()


def test_missing_database_does_not_create_empty_backup(tmp_path):
    with pytest.raises(ValueError, match="No existe"):
        create_backup(tmp_path, tmp_path)
    assert not list(tmp_path.glob("*.zip"))


def test_retention_keeps_recent_weekly_and_monthly_snapshots():
    now = datetime(2026, 11, 15, 20, tzinfo=UTC)
    recent = [(Path(f"recent-{i}"), now - timedelta(hours=i)) for i in range(10)]
    dates = ["2026-11-08", "2026-11-01", "2026-10-25", "2026-10-31",
             "2026-09-30", "2026-08-31", "2026-07-31", "2026-06-30",
             "2026-05-31", "2025-12-31"]
    older = [(Path(day), datetime.fromisoformat(day).replace(tzinfo=UTC)) for day in dates]
    expected = {path for path, _ in recent[:7]} | {Path(day) for day in dates[:8]}
    assert retained_backups(recent + older, now) == expected


def test_retention_handles_iso_year_boundary_sparse_and_future_copies():
    now = datetime(2027, 1, 5, tzinfo=UTC)
    recent = [(Path(f"recent-{i}"), now - timedelta(hours=i)) for i in range(8)]
    last_year_week = (Path("last-year-week"), datetime(2026, 12, 30, tzinfo=UTC))
    future = (Path("future"), now + timedelta(days=5))
    kept = retained_backups(recent + [last_year_week, future], now)
    assert last_year_week[0] in kept
    assert future[0] in kept
    sparse = [(Path("very-old"), datetime(2020, 1, 1, tzinfo=UTC))]
    assert retained_backups(sparse, now) == {Path("very-old")}


def test_pruning_only_removes_verified_obsolete_app_archives(tmp_path):
    data = tmp_path / "data"
    data.mkdir()
    with sqlite3.connect(data / "collection.db") as db:
        db.execute("CREATE TABLE cards (name TEXT)")
    output = tmp_path / "output"
    output.mkdir()
    newest = create_backup(data, output)
    old = []
    for index in range(9):
        day = datetime(2020, 1, 1, tzinfo=UTC) + timedelta(days=index)
        target = output / f"the-hedron-{day.strftime('%Y%m%dT%H%M%S%fZ')}-{index:08x}.zip"
        shutil.copyfile(newest, target)
        old.append(target)
    corrupt = output / "the-hedron-20100101T000000000000Z-11111111.zip"
    corrupt.write_bytes(b"not a zip")
    unrelated = output / "personal.zip"
    unrelated.write_bytes(b"personal data")
    nested = output / "nested"
    nested.mkdir()
    shutil.copyfile(newest, nested / old[0].name)
    removed = prune_backups(output, newest)
    assert set(removed) == set(old[:3])
    assert newest.exists()
    assert all(path.exists() for path in old[3:])
    assert corrupt.exists() and unrelated.exists()
    assert (nested / old[0].name).exists()


def test_failed_new_copy_verification_prevents_any_pruning(tmp_path):
    invalid = tmp_path / "the-hedron-20260101T000000000000Z-11111111.zip"
    invalid.write_bytes(b"invalid")
    older = tmp_path / "the-hedron-20200101T000000000000Z-22222222.zip"
    older.write_bytes(b"keep me")
    with pytest.raises(zipfile.BadZipFile):
        prune_backups(tmp_path, invalid)
    assert older.read_bytes() == b"keep me"


def test_pruning_rejects_newest_outside_destination(tmp_path):
    output = tmp_path / "output"
    output.mkdir()
    with pytest.raises(ValueError, match="carpeta de destino"):
        prune_backups(output, tmp_path / "elsewhere.zip")
