"""Consistent, portable user-data backups. Run: python -m backend.backup --help."""

import argparse
import hashlib
import json
import os
import sqlite3
import tempfile
import uuid
import zipfile
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

from backend.database import DATA


def digest(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def check_database(path):
    with closing(sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)) as db:
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("La copia SQLite no supera la comprobación de integridad")
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("La copia contiene referencias inconsistentes")


def verify(archive):
    """Restore into a temporary directory, never over the active collection."""
    with tempfile.TemporaryDirectory(prefix="hedron-verify-") as temp:
        with zipfile.ZipFile(archive) as bundle:
            manifest = json.loads(bundle.read("manifest.json"))
            if manifest["format"] != 1 or "collection.db" not in manifest["files"]:
                raise ValueError("Formato de copia desconocido")
            if set(bundle.namelist()) != {"manifest.json", *manifest["files"]}:
                raise ValueError("Contenido inesperado en la copia")
            for name, checksum in manifest["files"].items():
                target = (Path(temp) / name).resolve()
                if not target.is_relative_to(Path(temp).resolve()):
                    raise ValueError("Ruta insegura en la copia")
                target.parent.mkdir(parents=True, exist_ok=True)
                with bundle.open(name) as source, target.open("wb") as destination:
                    while chunk := source.read(1024 * 1024):
                        destination.write(chunk)
                if digest(target) != checksum:
                    raise ValueError(f"Checksum incorrecto: {name}")
            check_database(Path(temp) / "collection.db")
        return manifest


def create_backup(data, destination):
    data, destination = Path(data).resolve(), Path(destination).resolve()
    database = data / "collection.db"
    if not database.is_file():
        raise ValueError(f"No existe la colección: {database}")
    # A missing mounted Drive must fail rather than silently use another folder.
    if not destination.is_dir():
        raise ValueError(f"La carpeta de destino no está disponible: {destination}")
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
    name = f"the-hedron-{stamp}-{uuid.uuid4().hex[:8]}.zip"
    archive = destination / name
    pending = destination / (name + ".partial")
    try:
        with tempfile.TemporaryDirectory(prefix="hedron-backup-") as temp:
            snapshot = Path(temp) / "collection.db"
            with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as source:
                with closing(sqlite3.connect(snapshot)) as target:
                    source.backup(target, pages=256, sleep=0.05)
            check_database(snapshot)
            files = {"collection.db": snapshot}
            imports = data / "imports"
            for csv in sorted(imports.glob("*.csv")):
                if csv.resolve().is_relative_to(imports.resolve()):
                    files[f"imports/{csv.name}"] = csv
            manifest = {
                "format": 1,
                "application": "The Hedron",
                "created_utc": datetime.now(UTC).isoformat(),
                "files": {name: digest(path) for name, path in files.items()},
            }
            with zipfile.ZipFile(pending, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
                for member, path in files.items():
                    bundle.write(path, member)
                bundle.writestr("manifest.json", json.dumps(manifest, indent=2))
            verify(pending)
            os.replace(pending, archive)
    finally:
        pending.unlink(missing_ok=True)
    return archive


def main():
    parser = argparse.ArgumentParser(description="Copias verificadas de The Hedron")
    parser.add_argument("--destination", type=Path)
    parser.add_argument("--verify", type=Path, help="Probar una copia sin modificar la colección")
    args = parser.parse_args()
    if args.verify:
        print(json.dumps(verify(args.verify), indent=2))
        return
    destination = args.destination
    if destination is None:
        config = json.loads((DATA / "backup-settings.json").read_text(encoding="utf-8-sig"))
        destination = Path(config["destination"])
    archive = create_backup(DATA, destination)
    print(f"Copia creada y verificada: {archive}")
    print("La subida a la nube depende de la sincronización de Google Drive.")


if __name__ == "__main__":
    main()
