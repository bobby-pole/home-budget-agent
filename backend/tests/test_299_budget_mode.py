"""Tests for #299: budget_mode (full | bills_only), Lucide icon allowlist, and Alembic migration."""

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text


def test_create_and_list_budgets_with_mode_and_icon(client: TestClient):
    # Default budget starts as full / home
    res = client.get("/api/users/me/budgets")
    assert res.status_code == 200
    budgets = res.json()
    assert len(budgets) == 1
    assert budgets[0]["budget_mode"] == "full"
    assert budgets[0]["icon"] == "home"

    # Create bills_only budget with default icon (heart)
    create_mama = client.post(
        "/api/budgets",
        json={"name": "Mama", "budget_mode": "bills_only"},
    )
    assert create_mama.status_code == 200
    mama = create_mama.json()
    assert mama["name"] == "Mama"
    assert mama["budget_mode"] == "bills_only"
    assert mama["icon"] == "heart"

    # Create full budget with explicit Lucide icon
    create_car = client.post(
        "/api/budgets",
        json={"name": "Auto", "budget_mode": "full", "icon": "car"},
    )
    assert create_car.status_code == 200
    car = create_car.json()
    assert car["budget_mode"] == "full"
    assert car["icon"] == "car"

    # Verify list returns all 3 with modes & icons
    listed = client.get("/api/users/me/budgets").json()
    by_name = {b["name"]: b for b in listed}
    assert by_name["Mama"]["budget_mode"] == "bills_only"
    assert by_name["Mama"]["icon"] == "heart"
    assert by_name["Auto"]["icon"] == "car"


def test_update_budget_mode_and_icon_and_validation(client: TestClient):
    created = client.post(
        "/api/budgets",
        json={"name": "Rodzice", "budget_mode": "full"},
    ).json()
    budget_id = created["id"]

    # Update mode and icon
    patched = client.patch(
        f"/api/budgets/{budget_id}",
        json={"name": "Mama", "budget_mode": "bills_only", "icon": "users"},
    )
    assert patched.status_code == 200
    data = patched.json()
    assert data["name"] == "Mama"
    assert data["budget_mode"] == "bills_only"
    assert data["icon"] == "users"

    # Invalid icon rejected with 422
    bad_icon = client.patch(
        f"/api/budgets/{budget_id}",
        json={"icon": "not-an-allowed-icon"},
    )
    assert bad_icon.status_code == 422

    # Invalid budget_mode rejected with 422
    bad_mode = client.post(
        "/api/budgets",
        json={"name": "Bad", "budget_mode": "unknown_mode"},
    )
    assert bad_mode.status_code == 422

    # Whitespace-only or overly long names are rejected
    blank_name = client.post("/api/budgets", json={"name": "   "})
    assert blank_name.status_code == 422

    too_long_name = client.post("/api/budgets", json={"name": "A" * 101})
    assert too_long_name.status_code == 422

    blank_update = client.patch(f"/api/budgets/{budget_id}", json={"name": "   "})
    assert blank_update.status_code == 422


def test_alembic_299_budget_mode_migration_roundtrip(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    import app.database as app_database

    db_file = tmp_path / "test_299_migration.db"
    db_url = f"sqlite:///{db_file}"
    monkeypatch.setattr(app_database, "DATABASE_URL", db_url)

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "m9a4d61c3f25")
    engine = create_engine(db_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO budget (id, name, created_at) "
                "VALUES (1, 'Nasz dom', '2026-01-01 00:00:00')"
            )
        )

    command.upgrade(alembic_cfg, "n1b5e72d4a36")
    cols_after = {c["name"] for c in inspect(engine).get_columns("budget")}
    assert "budget_mode" in cols_after
    assert "icon" in cols_after

    with engine.connect() as conn:
        row = conn.execute(
            text("SELECT budget_mode, icon FROM budget WHERE id = 1")
        ).fetchone()
        assert row is not None
        assert row[0] == "full"
        assert row[1] is None

    command.downgrade(alembic_cfg, "m9a4d61c3f25")
    cols_down = {c["name"] for c in inspect(engine).get_columns("budget")}
    assert "budget_mode" not in cols_down
    assert "icon" not in cols_down

    command.upgrade(alembic_cfg, "n1b5e72d4a36")
    cols_re = {c["name"] for c in inspect(engine).get_columns("budget")}
    assert "budget_mode" in cols_re
    assert "icon" in cols_re
