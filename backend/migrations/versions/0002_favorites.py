"""Persist personal favorites independently of Scryfall and inventory imports."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "favorites",
        sa.Column("card_id", sa.String(), sa.ForeignKey("cards.id"), primary_key=True),
        sa.Column("created_at", sa.String(), nullable=False),
    )


def downgrade():
    op.drop_table("favorites")
