"""Independent buying lists and automatically linked deck shortages."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "want_lists",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("notes", sa.String(), nullable=False),
        sa.Column(
            "source_deck_id",
            sa.String(),
            sa.ForeignKey("decks.id", ondelete="CASCADE"),
            unique=True,
        ),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("signature", sa.String(), nullable=False),
        sa.Column("created_at", sa.String(), nullable=False),
        sa.Column("updated_at", sa.String(), nullable=False),
        sa.CheckConstraint("revision >= 1", name="ck_want_revision"),
    )
    op.create_table(
        "want_entries",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column(
            "list_id",
            sa.String(),
            sa.ForeignKey("want_lists.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("card_id", sa.String(), sa.ForeignKey("cards.id"), nullable=False),
        sa.Column("printing_id", sa.String(), sa.ForeignKey("printings.id"), nullable=False),
        sa.Column("finish", sa.String(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.UniqueConstraint("list_id", "printing_id", "finish"),
        sa.CheckConstraint("quantity > 0 AND quantity <= 1000", name="ck_want_quantity"),
        sa.CheckConstraint("finish IN ('nonfoil','foil','etched')", name="ck_want_finish"),
    )
    op.create_index("ix_want_entries_list_id", "want_entries", ["list_id"])


def downgrade():
    op.drop_table("want_entries")
    op.drop_table("want_lists")
