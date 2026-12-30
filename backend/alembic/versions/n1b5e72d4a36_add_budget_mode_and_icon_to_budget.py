"""add budget_mode and icon to budget

Revision ID: n1b5e72d4a36
Revises: m9a4d61c3f25
Create Date: 2026-12-30 01:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "n1b5e72d4a36"
down_revision: Union[str, Sequence[str], None] = "m9a4d61c3f25"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("budget")}

    if "budget_mode" not in columns:
        op.add_column(
            "budget",
            sa.Column(
                "budget_mode",
                sa.String(length=32),
                nullable=False,
                server_default="full",
            ),
        )
    if "icon" not in columns:
        op.add_column(
            "budget",
            sa.Column("icon", sa.String(length=32), nullable=True),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("budget")}

    with op.batch_alter_table("budget") as batch_op:
        if "icon" in columns:
            batch_op.drop_column("icon")
        if "budget_mode" in columns:
            batch_op.drop_column("budget_mode")
