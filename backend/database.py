import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

load_dotenv()
DATA = Path(os.getenv("MTG_DATA_DIR", str(Path(__file__).resolve().parents[1] / "data"))).resolve()
DATA.mkdir(parents=True, exist_ok=True)
DB = DATA / "collection.db"
engine = create_engine(
    f"sqlite:///{DB.as_posix()}",
    connect_args={"check_same_thread": False, "timeout": 30},
)


@event.listens_for(engine, "connect")
def configure(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA journal_mode=WAL")


Session = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    with Session() as session:
        yield session
