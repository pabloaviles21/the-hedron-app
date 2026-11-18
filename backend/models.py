from datetime import datetime, timezone

from sqlalchemy import JSON, CheckConstraint, Float, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base


def now():
    return datetime.now(timezone.utc).isoformat()


class Card(Base):
    __tablename__ = "cards"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String, index=True)
    cmc: Mapped[float] = mapped_column(Float, default=0, index=True)
    data: Mapped[dict] = mapped_column(JSON)


class Printing(Base):
    __tablename__ = "printings"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    card_id: Mapped[str] = mapped_column(ForeignKey("cards.id"), index=True)
    set_code: Mapped[str] = mapped_column(String, index=True)
    collector_number: Mapped[str] = mapped_column(String)
    rarity: Mapped[str] = mapped_column(String, index=True)
    data: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[str] = mapped_column(String, default=now)


class CollectionItem(Base):
    __tablename__ = "collection_items"
    __table_args__ = (
        UniqueConstraint("printing_id", "language", "condition", "finish", "folder"),
        CheckConstraint(
            "manual_quantity >= 0 AND manual_quantity <= quantity", name="ck_item_manual_quantity"
        ),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    printing_id: Mapped[str] = mapped_column(ForeignKey("printings.id"), index=True)
    quantity: Mapped[int] = mapped_column(Integer)
    manual_quantity: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    language: Mapped[str] = mapped_column(String)
    condition: Mapped[str] = mapped_column(String)
    finish: Mapped[str] = mapped_column(String)
    folder: Mapped[str] = mapped_column(String, index=True)
    extra: Mapped[dict] = mapped_column(JSON, default=dict)


class Import(Base):
    __tablename__ = "imports"
    id: Mapped[str] = mapped_column(primary_key=True)
    created_at: Mapped[str] = mapped_column(default=now)
    filename: Mapped[str]
    mode: Mapped[str]
    status: Mapped[str] = mapped_column(default="preview")
    data: Mapped[dict] = mapped_column(JSON)


class Favorite(Base):
    __tablename__ = "favorites"
    card_id: Mapped[str] = mapped_column(ForeignKey("cards.id"), primary_key=True)
    created_at: Mapped[str] = mapped_column(String, default=now)


class Deck(Base):
    __tablename__ = "decks"
    __table_args__ = (CheckConstraint("revision >= 1", name="ck_deck_revision"),)
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String)
    format: Mapped[str] = mapped_column(String, index=True)
    description: Mapped[str] = mapped_column(String, default="")
    status: Mapped[str] = mapped_column(String, default="draft")
    archived: Mapped[bool] = mapped_column(default=False)
    cover_id: Mapped[str | None] = mapped_column(ForeignKey("printings.id"), nullable=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[str] = mapped_column(String, default=now)
    updated_at: Mapped[str] = mapped_column(String, default=now, index=True)
    settings: Mapped[dict] = mapped_column(JSON, default=dict)


class DeckEntry(Base):
    __tablename__ = "deck_entries"
    __table_args__ = (
        UniqueConstraint("deck_id", "card_id", "zone"),
        CheckConstraint("quantity >= 0", name="ck_deck_entry_quantity"),
        CheckConstraint("zone IN ('commander','main','side','maybe')", name="ck_deck_entry_zone"),
    )
    id: Mapped[str] = mapped_column(String, primary_key=True)
    deck_id: Mapped[str] = mapped_column(ForeignKey("decks.id"), index=True)
    card_id: Mapped[str] = mapped_column(ForeignKey("cards.id"), index=True)
    zone: Mapped[str] = mapped_column(String)
    quantity: Mapped[int] = mapped_column(Integer)
    printing_id: Mapped[str | None] = mapped_column(ForeignKey("printings.id"), nullable=True)
    category: Mapped[str] = mapped_column(String, default="")
    replacement_card_id: Mapped[str | None] = mapped_column(String, nullable=True)


class DeckAllocation(Base):
    __tablename__ = "deck_allocations"
    __table_args__ = (
        UniqueConstraint("entry_id", "item_id"),
        CheckConstraint("quantity > 0", name="ck_deck_allocation_quantity"),
    )
    id: Mapped[str] = mapped_column(String, primary_key=True)
    deck_id: Mapped[str] = mapped_column(ForeignKey("decks.id"), index=True)
    entry_id: Mapped[str] = mapped_column(ForeignKey("deck_entries.id"), index=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("collection_items.id"), index=True)
    quantity: Mapped[int] = mapped_column(Integer)


class DeckVersion(Base):
    __tablename__ = "deck_versions"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    deck_id: Mapped[str] = mapped_column(ForeignKey("decks.id"), index=True)
    created_at: Mapped[str] = mapped_column(String, default=now)
    name: Mapped[str] = mapped_column(String)
    data: Mapped[dict] = mapped_column(JSON)


class DeckImport(Base):
    __tablename__ = "deck_imports"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    created_at: Mapped[str] = mapped_column(String, default=now)
    data: Mapped[dict] = mapped_column(JSON)
    deck_id: Mapped[str | None] = mapped_column(ForeignKey("decks.id"), nullable=True)


class CatalogQuery(Base):
    __tablename__ = "catalog_queries"
    key: Mapped[str] = mapped_column(String, primary_key=True)
    updated_at: Mapped[str] = mapped_column(String, default=now)
    data: Mapped[dict] = mapped_column(JSON)


class SyncState(Base):
    __tablename__ = "sync_state"
    key: Mapped[str] = mapped_column(String, primary_key=True)
    data: Mapped[dict] = mapped_column(JSON, default=dict)


class CardPreference(Base):
    __tablename__ = "card_preferences"
    card_id: Mapped[str] = mapped_column(ForeignKey("cards.id"), primary_key=True)
    printing_id: Mapped[str] = mapped_column(ForeignKey("printings.id"))


class WantList(Base):
    __tablename__ = "want_lists"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String)
    notes: Mapped[str] = mapped_column(String, default="")
    source_deck_id: Mapped[str | None] = mapped_column(
        ForeignKey("decks.id", ondelete="CASCADE"), unique=True, nullable=True
    )
    revision: Mapped[int] = mapped_column(Integer, default=1)
    signature: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[str] = mapped_column(String, default=now)
    updated_at: Mapped[str] = mapped_column(String, default=now)
    __table_args__ = (CheckConstraint("revision >= 1", name="ck_want_revision"),)


class WantEntry(Base):
    __tablename__ = "want_entries"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    list_id: Mapped[str] = mapped_column(
        ForeignKey("want_lists.id", ondelete="CASCADE"), index=True
    )
    card_id: Mapped[str] = mapped_column(ForeignKey("cards.id"))
    printing_id: Mapped[str] = mapped_column(ForeignKey("printings.id"))
    finish: Mapped[str] = mapped_column(String, default="nonfoil")
    quantity: Mapped[int] = mapped_column(Integer)
    __table_args__ = (
        UniqueConstraint("list_id", "printing_id", "finish"),
        CheckConstraint("quantity > 0 AND quantity <= 1000", name="ck_want_quantity"),
        CheckConstraint("finish IN ('nonfoil','foil','etched')", name="ck_want_finish"),
    )
