"""Initial inventory and metadata schema."""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "cards",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("cmc", sa.Float(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
    )
    op.create_index("ix_cards_name", "cards", ["name"])
    op.create_index("ix_cards_cmc", "cards", ["cmc"])
    op.create_table(
        "printings",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("card_id", sa.String(), sa.ForeignKey("cards.id"), nullable=False),
        sa.Column("set_code", sa.String(), nullable=False),
        sa.Column("collector_number", sa.String(), nullable=False),
        sa.Column("rarity", sa.String(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.String(), nullable=False),
    )
    for col in ["card_id", "set_code", "rarity"]:
        op.create_index("ix_printings_" + col, "printings", [col])
    op.create_table(
        "collection_items",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("printing_id", sa.String(), sa.ForeignKey("printings.id"), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("language", sa.String(), nullable=False),
        sa.Column("condition", sa.String(), nullable=False),
        sa.Column("finish", sa.String(), nullable=False),
        sa.Column("folder", sa.String(), nullable=False),
        sa.Column("extra", sa.JSON(), nullable=False),
        sa.UniqueConstraint("printing_id", "language", "condition", "finish", "folder"),
    )
    op.create_index("ix_collection_items_printing_id", "collection_items", ["printing_id"])
    op.create_index("ix_collection_items_folder", "collection_items", ["folder"])
    op.create_table(
        "imports",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("filename", sa.String(), nullable=False),
        sa.Column("mode", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
    )


def downgrade():
    for table in ["imports", "collection_items", "printings", "cards"]:
        op.drop_table(table)
