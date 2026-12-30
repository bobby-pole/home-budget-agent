"""Regression tests for security and cleanup fixes from PR #280-#284 code review."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app import api as app_api
from app.config import settings
from app.models import (
    Account,
    Budget,
    BudgetMember,
    ExternalReceiptConnection,
    ReceiptScan,
    ScanStatus,
    Transaction,
    User,
)


def test_viewer_cannot_import_bank_statement(client: TestClient, session: Session):
    """Budget viewers must receive 403 when attempting to commit a bank CSV import."""
    membership = session.exec(select(BudgetMember)).first()
    assert membership is not None
    membership.role = "viewer"
    session.add(membership)
    session.commit()

    resp = client.post(
        "/api/transactions/import",
        files={"file": ("statement.csv", b"date,amount\n2026-01-01,-10.00\n", "text/csv")},
        data={"dry_run": "false"},
    )
    assert resp.status_code == 403


def test_bank_statement_import_and_preview_enforce_size_limit(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    """Both preview and import endpoints must reject oversized files before full buffering."""
    monkeypatch.setattr(settings, "UPLOAD_MAX_FILE_BYTES", 64)
    oversized = b"x" * 256

    preview_resp = client.post(
        "/api/transactions/import/preview",
        files={"file": ("big.csv", oversized, "text/csv")},
    )
    assert preview_resp.status_code == 400

    import_resp = client.post(
        "/api/transactions/import",
        files={"file": ("big.csv", oversized, "text/csv")},
    )
    assert import_resp.status_code == 400


def test_delete_budget_cleans_accounts_scan_files_and_default_budget(
    client: TestClient,
    session: Session,
    tmp_path: Path,
):
    """Deleting a budget must remove accounts, scan files on disk, and update user default_budget_id."""
    user = session.exec(select(User)).first()
    assert user is not None and user.id is not None

    # Create a second budget so deleting it is allowed
    created = client.post("/api/budgets", json={"name": "To Delete"}).json()
    target_budget_id = created["id"]

    # Point user's default_budget_id to the budget about to be deleted
    user.default_budget_id = target_budget_id
    session.add(user)

    account = Account(name="Temp Account", budget_id=target_budget_id)
    session.add(account)
    session.flush()

    scan_file = tmp_path / "orphan_receipt.jpg"
    scan_file.write_bytes(b"\xff\xd8\xffdummy")

    tx = Transaction(
        merchant_name="Test Shop",
        budget_id=target_budget_id,
        account_id=account.id,
        uploaded_by=user.id,
    )
    session.add(tx)
    session.flush()
    assert tx.id is not None

    scan = ReceiptScan(
        transaction_id=tx.id,
        image_path=str(scan_file),
        status=ScanStatus.FAILED,
        content_hash="deadbeef",
    )
    session.add(scan)
    session.commit()

    resp = client.delete(f"/api/budgets/{target_budget_id}")
    assert resp.status_code == 200

    # Account and file on disk are removed
    assert session.exec(select(Account).where(Account.budget_id == target_budget_id)).first() is None
    assert not scan_file.exists()

    # User's default_budget_id was reassigned away from deleted budget
    session.refresh(user)
    assert user.default_budget_id != target_budget_id
    assert user.default_budget_id is not None


def test_list_import_jobs_rejects_invalid_job_type(client: TestClient):
    resp = client.get("/api/import-jobs", params={"job_type": "not_a_real_type"})
    assert resp.status_code == 422


def test_desktop_oauth_rejects_concurrent_login_for_same_connection(
    client: TestClient,
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
):
    """Concurrent desktop OAuth requests for the same connection must return 409."""
    monkeypatch.setattr(settings, "DEMO_MODE", False)
    monkeypatch.setattr(settings, "IMPORT_WORKER_ROLE", "trusted_local")
    monkeypatch.setattr(
        "app.adapters.lidl_desktop_oauth.is_desktop_oauth_available",
        lambda: True,
    )

    user = session.exec(select(User)).first()
    budget = session.exec(select(Budget)).first()
    assert user is not None and user.id is not None
    assert budget is not None and budget.id is not None

    conn = ExternalReceiptConnection(
        budget_id=budget.id,
        owner_user_id=user.id,
        provider="lidl",
    )
    session.add(conn)
    session.commit()
    session.refresh(conn)
    assert conn.id is not None

    app_api._ACTIVE_DESKTOP_OAUTH_CONNECTIONS.add(conn.id)
    try:
        resp = client.post(f"/api/connections/{conn.id}/oauth/desktop-login")
        assert resp.status_code == 409
    finally:
        app_api._ACTIVE_DESKTOP_OAUTH_CONNECTIONS.discard(conn.id)
