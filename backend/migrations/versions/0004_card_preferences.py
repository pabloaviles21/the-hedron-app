"""Persist preferred owned printings independently of inventory replacement."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "card_preferences",
        sa.Column("card_id", sa.String(), sa.ForeignKey("cards.id"), primary_key=True),
        sa.Column("printing_id", sa.String(), sa.ForeignKey("printings.id"), nullable=False),
    )


def downgrade():
    op.drop_table("card_preferences")
