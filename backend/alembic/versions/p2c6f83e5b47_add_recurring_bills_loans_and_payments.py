"""add recurring bills, loans, and obligation payments (#300)

Revision ID: p2c6f83e5b47
Revises: n1b5e72d4a36
Create Date: 2026-12-30 10:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "p2c6f83e5b47"
down_revision: Union[str, Sequence[str], None] = "n1b5e72d4a36"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "recurring_bill" not in existing_tables:
        op.create_table(
            "recurring_bill",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("budget_id", sa.Integer(), sa.ForeignKey("budget.id"), nullable=False),
            sa.Column("name", sa.String(), nullable=False),
            sa.Column("payee", sa.String(), nullable=True),
            sa.Column("amount", sa.Numeric(12, 2), nullable=False),
            sa.Column("is_estimated", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("cadence", sa.String(length=24), nullable=False, server_default="monthly"),
            sa.Column("due_day", sa.Integer(), nullable=False),
            sa.Column("start_month", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("category_id", sa.Integer(), sa.ForeignKey("category.id"), nullable=True),
            sa.Column("account_id", sa.Integer(), sa.ForeignKey("account.id"), nullable=True),
            sa.Column("iban", sa.String(), nullable=True),
            sa.Column("transfer_title", sa.String(), nullable=True),
            sa.Column("bank_url", sa.String(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_recurring_bill_budget_id", "recurring_bill", ["budget_id"])

    if "loan_obligation" not in existing_tables:
        op.create_table(
            "loan_obligation",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("budget_id", sa.Integer(), sa.ForeignKey("budget.id"), nullable=False),
            sa.Column("name", sa.String(), nullable=False),
            sa.Column("creditor", sa.String(), nullable=False),
            sa.Column("monthly_installment", sa.Numeric(12, 2), nullable=False),
            sa.Column("due_day", sa.Integer(), nullable=False),
            sa.Column("initial_principal", sa.Numeric(12, 2), nullable=False),
            sa.Column("remaining_balance", sa.Numeric(12, 2), nullable=False),
            sa.Column("total_installments", sa.Integer(), nullable=True),
            sa.Column("remaining_installments", sa.Integer(), nullable=True),
            sa.Column("category_id", sa.Integer(), sa.ForeignKey("category.id"), nullable=True),
            sa.Column("account_id", sa.Integer(), sa.ForeignKey("account.id"), nullable=True),
            sa.Column("iban", sa.String(), nullable=True),
            sa.Column("transfer_title", sa.String(), nullable=True),
            sa.Column("bank_url", sa.String(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_loan_obligation_budget_id", "loan_obligation", ["budget_id"])

    if "obligation_payment" not in existing_tables:
        op.create_table(
            "obligation_payment",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("budget_id", sa.Integer(), sa.ForeignKey("budget.id"), nullable=False),
            sa.Column("kind", sa.String(length=16), nullable=False),
            sa.Column("recurring_bill_id", sa.Integer(), sa.ForeignKey("recurring_bill.id"), nullable=True),
            sa.Column("loan_obligation_id", sa.Integer(), sa.ForeignKey("loan_obligation.id"), nullable=True),
            sa.Column("year", sa.Integer(), nullable=False),
            sa.Column("month", sa.Integer(), nullable=False),
            sa.Column("due_date", sa.String(), nullable=False),
            sa.Column("planned_amount", sa.Numeric(12, 2), nullable=False),
            sa.Column("paid_amount", sa.Numeric(12, 2), nullable=False),
            sa.Column("paid_at", sa.DateTime(), nullable=False),
            sa.Column("linked_transaction_id", sa.Integer(), sa.ForeignKey("transaction.id"), nullable=True),
        )
        op.create_index("ix_obligation_payment_budget_id", "obligation_payment", ["budget_id"])
        op.create_index("ix_obligation_payment_recurring_bill_id", "obligation_payment", ["recurring_bill_id"])
        op.create_index("ix_obligation_payment_loan_obligation_id", "obligation_payment", ["loan_obligation_id"])
        op.create_index(
            "uq_obligation_payment_bill_month",
            "obligation_payment",
            ["recurring_bill_id", "year", "month"],
            unique=True,
            sqlite_where=sa.text("recurring_bill_id IS NOT NULL"),
        )
        op.create_index(
            "uq_obligation_payment_loan_month",
            "obligation_payment",
            ["loan_obligation_id", "year", "month"],
            unique=True,
            sqlite_where=sa.text("loan_obligation_id IS NOT NULL"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "obligation_payment" in existing_tables:
        op.drop_table("obligation_payment")
    if "loan_obligation" in existing_tables:
        op.drop_table("loan_obligation")
    if "recurring_bill" in existing_tables:
        op.drop_table("recurring_bill")
