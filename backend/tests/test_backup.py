import json
import sqlite3
import zipfile

import pytest

from backend.backup import create_backup, verify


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
