"""Remember the proposed outgoing card for a maybeboard entry."""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("deck_entries", sa.Column("replacement_card_id", sa.String(), nullable=True))


def downgrade():
    op.drop_column("deck_entries", "replacement_card_id")
