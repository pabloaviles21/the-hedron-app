"""Deck lists, physical reservations, versions and cached catalog searches."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "decks",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("format", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("archived", sa.Boolean(), nullable=False),
        sa.Column("cover_id", sa.String(), sa.ForeignKey("printings.id")),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("updated_at", sa.String(), nullable=False),
        sa.Column("settings", sa.JSON(), nullable=False),
        sa.CheckConstraint("revision >= 1", name="ck_deck_revision"),
    )
    op.create_table(
        "deck_entries",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("deck_id", sa.String(), sa.ForeignKey("decks.id"), nullable=False),
        sa.Column("card_id", sa.String(), sa.ForeignKey("cards.id"), nullable=False),
        sa.Column("zone", sa.String(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("printing_id", sa.String(), sa.ForeignKey("printings.id")),
        sa.Column("category", sa.String(), nullable=False),
        sa.UniqueConstraint("deck_id", "card_id", "zone"),
        sa.CheckConstraint("quantity >= 0", name="ck_deck_entry_quantity"),
        sa.CheckConstraint(
            "zone IN ('commander','main','side','maybe')", name="ck_deck_entry_zone"
        ),
    )
    op.create_table(
        "deck_allocations",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("deck_id", sa.String(), sa.ForeignKey("decks.id"), nullable=False),
        sa.Column("entry_id", sa.String(), sa.ForeignKey("deck_entries.id"), nullable=False),
        sa.Column("item_id", sa.Integer(), sa.ForeignKey("collection_items.id"), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.UniqueConstraint("entry_id", "item_id"),
        sa.CheckConstraint("quantity > 0", name="ck_deck_allocation_quantity"),
    )
    op.create_table(
        "deck_versions",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("deck_id", sa.String(), sa.ForeignKey("decks.id"), nullable=False),
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
    )
    op.create_table(
        "deck_imports",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("deck_id", sa.String(), sa.ForeignKey("decks.id")),
    )
    op.create_table(
        "catalog_queries",
        sa.Column("key", sa.String(), primary_key=True),
        sa.Column("updated_at", sa.String(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
    )
    for table, cols in {
        "decks": ["format", "updated_at"],
        "deck_entries": ["deck_id", "card_id"],
        "deck_allocations": ["deck_id", "entry_id", "item_id"],
        "deck_versions": ["deck_id"],
    }.items():
        for col in cols:
            op.create_index(f"ix_{table}_{col}", table, [col])


def downgrade():
    for table in [
        "catalog_queries",
        "deck_imports",
        "deck_versions",
        "deck_allocations",
        "deck_entries",
        "decks",
    ]:
        op.drop_table(table)
