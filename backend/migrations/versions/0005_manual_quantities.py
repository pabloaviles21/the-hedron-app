"""Track unsynchronized manual additions without changing physical totals."""

import json

import sqlalchemy as sa
from alembic import op

from backend.services.manual_provenance import recover_manual_quantities

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "collection_items",
        sa.Column(
            "manual_quantity",
            sa.Integer(),
            sa.CheckConstraint(
                "manual_quantity >= 0 AND manual_quantity <= quantity",
                name="ck_item_manual_quantity",
            ),
            nullable=False,
            server_default="0",
        ),
    )
    connection = op.get_bind()
    items = list(
        connection.execute(sa.text("SELECT id,folder,quantity FROM collection_items")).mappings()
    )
    events = [
        dict(row, data=json.loads(row["data"]) if isinstance(row["data"], str) else row["data"])
        for row in connection.execute(
            sa.text("SELECT id,created_at,mode,data FROM imports WHERE status='confirmed'")
        ).mappings()
    ]
    for item_id, quantity in recover_manual_quantities(items, events).items():
        connection.execute(
            sa.text("UPDATE collection_items SET manual_quantity=:quantity WHERE id=:id"),
            {"quantity": quantity, "id": item_id},
        )


def downgrade():
    op.drop_column("collection_items", "manual_quantity")
