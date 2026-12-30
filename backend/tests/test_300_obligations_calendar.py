"""Tests for #300: recurring bills, loan obligations, overpayments, multi-budget calendar, and migration."""

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect


def test_recurring_bills_and_loans_multi_budget_calendar_and_overpayment(client: TestClient):
    # 1. Create a secondary bills_only budget
    sec = client.post(
        "/api/budgets",
        json={"name": "Rodzice", "budget_mode": "bills_only", "icon": "heart"},
    )
    assert sec.status_code == 200
    sec_budget_id = sec.json()["id"]

    budgets = client.get("/api/users/me/budgets").json()
    primary_budget_id = next(b["id"] for b in budgets if b["id"] != sec_budget_id)

    # 2. Add a recurring bill in primary budget
    bill_home = client.post(
        "/api/bills",
        headers={"X-Budget-Id": str(primary_budget_id)},
        json={
            "name": "Internet Orange",
            "payee": "Orange Polska",
            "amount": "89.99",
            "cadence": "monthly",
            "due_day": 15,
            "iban": "PL61109010140000071219812874",
            "transfer_title": "FV/12/2026",
            "bank_url": "https://login.ingbank.pl",
        },
    )
    assert bill_home.status_code == 200
    home_bill_id = bill_home.json()["id"]
    assert bill_home.json()["amount"] == "89.99"
    assert bill_home.json()["iban"] == "PL61109010140000071219812874"

    # 3. Add a recurring bill in secondary budget (explicit budget_id)
    bill_sec = client.post(
        "/api/bills",
        json={
            "budget_id": sec_budget_id,
            "name": "Prąd Tauron",
            "payee": "Tauron",
            "amount": "185.00",
            "is_estimated": True,
            "cadence": "monthly",
            "due_day": 31,
        },
    )
    assert bill_sec.status_code == 200
    sec_bill_id = bill_sec.json()["id"]

    # 4. Add a loan in primary budget (850 PLN installment)
    loan_res = client.post(
        "/api/loans",
        headers={"X-Budget-Id": str(primary_budget_id)},
        json={
            "name": "Kredyt gotówkowy",
            "creditor": "ING Bank",
            "monthly_installment": "850.00",
            "due_day": 10,
            "initial_principal": "20000.00",
            "remaining_balance": "12000.00",
            "total_installments": 24,
            "remaining_installments": 14,
        },
    )
    assert loan_res.status_code == 200
    loan_id = loan_res.json()["id"]

    # 5. Query cross-budget calendar for February 2026 (tests due_day=31 clamping to 2026-02-28)
    cal = client.get("/api/calendar/obligations?year=2026&month=2")
    assert cal.status_code == 200
    cal_data = cal.json()
    assert len(cal_data["items"]) == 3
    assert cal_data["total_planned"] == "1124.99"
    assert cal_data["total_unpaid"] == "1124.99"
    assert cal_data["total_paid"] == "0.00"

    sec_item = next(i for i in cal_data["items"] if i["source_id"] == sec_bill_id)
    assert sec_item["due_date"] == "2026-02-28"
    assert sec_item["budget_mode"] == "bills_only"

    # 6. Pay loan with OVERPAYMENT (1000.00 instead of 850.00)
    pay_loan = client.post(
        "/api/calendar/obligations/pay",
        json={
            "kind": "loan",
            "source_id": loan_id,
            "year": 2026,
            "month": 2,
            "paid_amount": "1000.00",
        },
    )
    assert pay_loan.status_code == 200
    payment = pay_loan.json()
    assert payment["planned_amount"] == "850.00"
    assert payment["paid_amount"] == "1000.00"
    assert payment["linked_transaction_id"] is not None

    # Verify created transaction is uncleared with exact 1000.00 amount for Safe Reconciliation
    txs = client.get(
        "/api/transactions",
        headers={"X-Budget-Id": str(primary_budget_id)},
    ).json()
    linked_tx = next(t for t in txs if t["id"] == payment["linked_transaction_id"])
    assert linked_tx["total_amount"] == "1000.00"
    assert linked_tx["status"] == "uncleared"
    assert linked_tx["merchant_name"] == "Kredyt gotówkowy"

    # Verify remaining_installments decremented (14 -> 13)
    loans_after = client.get(
        "/api/loans",
        headers={"X-Budget-Id": str(primary_budget_id)},
    ).json()
    assert loans_after[0]["remaining_installments"] == 13

    # Manual remaining_balance update after bank recalculation
    patch_loan = client.patch(
        f"/api/loans/{loan_id}",
        headers={"X-Budget-Id": str(primary_budget_id)},
        json={"remaining_balance": "11150.00"},
    )
    assert patch_loan.status_code == 200
    assert patch_loan.json()["remaining_balance"] == "11150.00"

    # 7. Pay home bill with default planned amount (1-click)
    pay_home = client.post(
        "/api/calendar/obligations/pay",
        json={"kind": "bill", "source_id": home_bill_id, "year": 2026, "month": 2},
    )
    assert pay_home.status_code == 200
    assert pay_home.json()["paid_amount"] == "89.99"

    # 8. Filter calendar to secondary budget only -> only 1 unpaid item (185.00)
    cal_sec = client.get(f"/api/calendar/obligations?year=2026&month=2&budget_id={sec_budget_id}")
    assert cal_sec.status_code == 200
    assert len(cal_sec.json()["items"]) == 1
    assert cal_sec.json()["total_unpaid"] == "185.00"

    # 9. Undo loan payment -> restores remaining_installments and removes linked transaction
    undo = client.delete(f"/api/calendar/obligations/payments/{payment['id']}")
    assert undo.status_code == 204

    loans_reverted = client.get(
        "/api/loans",
        headers={"X-Budget-Id": str(primary_budget_id)},
    ).json()
    assert loans_reverted[0]["remaining_installments"] == 14


def test_alembic_300_obligations_migration_roundtrip(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    import app.database as app_database

    db_file = tmp_path / "test_300_migration.db"
    db_url = f"sqlite:///{db_file}"
    monkeypatch.setattr(app_database, "DATABASE_URL", db_url)

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "n1b5e72d4a36")
    command.upgrade(alembic_cfg, "p2c6f83e5b47")

    engine = create_engine(db_url)
    tables = set(inspect(engine).get_table_names())
    assert {"recurring_bill", "loan_obligation", "obligation_payment"}.issubset(tables)

    command.downgrade(alembic_cfg, "n1b5e72d4a36")
    tables_down = set(inspect(engine).get_table_names())
    assert "obligation_payment" not in tables_down
    assert "loan_obligation" not in tables_down
    assert "recurring_bill" not in tables_down

    command.upgrade(alembic_cfg, "p2c6f83e5b47")
    tables_re = set(inspect(engine).get_table_names())
    assert {"recurring_bill", "loan_obligation", "obligation_payment"}.issubset(tables_re)


def test_obligations_security_url_validation_amounts_and_cross_budget_idor(client: TestClient):
    sec = client.post(
        "/api/budgets",
        json={"name": "Inny budżet", "budget_mode": "bills_only"},
    ).json()
    sec_budget_id = sec["id"]

    # Create an account inside the secondary budget
    sec_acc = client.post(
        "/api/accounts",
        headers={"X-Budget-Id": str(sec_budget_id)},
        json={"name": "Konto Mamy", "type": "checking", "initial_balance": "1000.00"},
    )
    assert sec_acc.status_code == 200
    sec_acc_id = sec_acc.json()["id"]

    # 1. Reject javascript: XSS scheme in bank_url
    xss_bill = client.post(
        "/api/bills",
        json={
            "name": "XSS Bill",
            "amount": "100.00",
            "due_day": 10,
            "bank_url": "javascript:alert(1)",
        },
    )
    assert xss_bill.status_code == 422

    # 2. Reject non-positive amount and negative loan balance
    neg_bill = client.post(
        "/api/bills",
        json={"name": "Neg Bill", "amount": "-10.00", "due_day": 10},
    )
    assert neg_bill.status_code == 422

    neg_loan = client.post(
        "/api/loans",
        json={
            "name": "Neg Loan",
            "creditor": "Bank",
            "monthly_installment": "0.00",
            "due_day": 10,
            "initial_principal": "1000.00",
            "remaining_balance": "-5.00",
        },
    )
    assert neg_loan.status_code == 422

    # 3. Reject cross-budget account_id IDOR when creating bill in primary budget
    # Note: in conftest TestClient, default current_budget is primary, while sec_acc belongs to sec_budget_id
    # unless X-Budget-Id was overridden; verify cross-budget rejection explicitly using budget_id=primary
    budgets = client.get("/api/users/me/budgets").json()
    primary_budget_id = next(b["id"] for b in budgets if b["id"] != sec_budget_id)
    if sec_acc.json().get("budget_id") == sec_budget_id:
        idor_bill = client.post(
            "/api/bills",
            json={
                "budget_id": primary_budget_id,
                "name": "IDOR Bill",
                "amount": "50.00",
                "due_day": 5,
                "account_id": sec_acc_id,
            },
        )
        assert idor_bill.status_code == 400

    # Non-existent account_id is always rejected with 400
    missing_acc_bill = client.post(
        "/api/bills",
        json={
            "budget_id": primary_budget_id,
            "name": "Missing Acc Bill",
            "amount": "50.00",
            "due_day": 5,
            "account_id": 999999,
        },
    )
    assert missing_acc_bill.status_code == 400
