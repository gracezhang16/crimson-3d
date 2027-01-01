"""Settings and accounts for the public demo: production mode, absolute paths,
the samples-only database and the demo account."""

import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

from create_demo import create_demo
from helpers import DEMO_EMAIL, db
from init_db import build_database

ROOT = Path(__file__).resolve().parent.parent


def start_app(tmp_path, code="", **settings):
    """Import app.py in a new Python process, started from another folder."""
    env = {k: v for k, v in os.environ.items() if k not in ("SECRET_KEY", "FLASK_DEBUG", "CRIMSON3D_PRODUCTION")}
    env.update(settings, PYTHONPATH=str(ROOT))
    return subprocess.run([sys.executable, "-c", "from app import app\n" + code],
                          cwd=tmp_path, env=env, capture_output=True, text=True)


@pytest.mark.parametrize("key", [None, "", "dev-only-not-secret"])
def test_production_refuses_a_missing_or_public_key(tmp_path, key):
    settings = {} if key is None else {"SECRET_KEY": key}
    result = start_app(tmp_path, CRIMSON3D_PRODUCTION="1", **settings)
    assert result.returncode != 0
    assert "Set SECRET_KEY" in result.stderr


def test_production_has_no_debugger_and_an_https_only_cookie(tmp_path):
    code = "print(app.debug, app.config['SESSION_COOKIE_SECURE'], app.config['CSRF_ENABLED'])"
    result = start_app(tmp_path, code, CRIMSON3D_PRODUCTION="1", SECRET_KEY="x" * 64, FLASK_DEBUG="1")
    assert result.stdout.split() == ["False", "True", "True"], result.stderr


def test_local_use_needs_no_settings(tmp_path):
    assert start_app(tmp_path).returncode == 0


def test_paths_do_not_depend_on_the_starting_folder(tmp_path):
    env = {k: v for k, v in os.environ.items() if k != "CRIMSON3D_DB"}
    env["PYTHONPATH"] = str(ROOT)
    result = subprocess.run(
        [sys.executable, "-c", "import config; print(config.database_url()); print(config.SESSION_DIR)"],
        cwd=tmp_path, env=env, capture_output=True, text=True,
    )
    assert result.stdout.splitlines() == [f"sqlite:///{ROOT}/crimson3d.db", f"{ROOT}/flask_session"]


def test_samples_only_has_no_real_dorm(tmp_path):
    from cs50 import SQL
    url = f"sqlite:///{tmp_path / 'samples.db'}"
    build_database(url, samples_only=True)
    site = SQL(url)
    assert [row["name"] for row in site.execute("SELECT name FROM dorms")] == ["Demo Hall"]
    types = site.execute("SELECT name, measured_by FROM suite_types")
    assert len(types) == 3
    assert all("(sample)" in row["name"] and "Sample data" in row["measured_by"] for row in types)


# --- The demo account -------------------------------------------------------

def test_demo_visitor_is_a_student_who_cannot_open_admin(client):
    from app import app
    create_demo()
    assert "Try the demo" in client.get("/login").get_data(as_text=True)
    assert client.post("/demo-login").status_code == 302
    assert db.execute("SELECT role FROM users WHERE email = ?", DEMO_EMAIL)[0]["role"] == "student"
    assert client.get("/my-suite").status_code == 302

    checked = 0
    for rule in app.url_map.iter_rules():
        if rule.rule.startswith("/admin"):
            for method in rule.methods - {"HEAD", "OPTIONS"}:
                path = re.sub(r"<[^>]+>", "1", rule.rule)
                assert client.open(path, method=method).status_code == 403, (method, path)
                checked += 1
    assert checked > 15


def test_running_it_again_resets_only_the_demo_account():
    other = db.execute("INSERT INTO users (email, hash) VALUES ('other@example.com', 'x')")
    type_id = db.execute("SELECT id FROM suite_types LIMIT 1")[0]["id"]
    db.execute("INSERT INTO layouts (user_id, suite_type_id, name) VALUES (?, ?, 'Keep')", other, type_id)
    demo = create_demo()
    db.execute("UPDATE layouts SET name = 'Messy' WHERE user_id = ?", demo)

    assert create_demo() == demo
    names = db.execute("SELECT name FROM layouts WHERE user_id = ? ORDER BY id", demo)
    assert [row["name"] for row in names] == ["Move-in day", "Single with a rug"]
    assert len(db.execute("SELECT id FROM layouts WHERE user_id = ?", other)) == 1
    assert db.execute(
        "SELECT COUNT(*) AS n FROM placements JOIN furniture ON furniture.id = furniture_id "
        "JOIN layouts ON layouts.id = layout_id WHERE user_id = ? AND layouts.name = 'Single with a rug' AND slug = 'rug-5x8'", demo)[0]["n"] == 1


def test_the_script_runs_without_error_output():
    result = subprocess.run([sys.executable, str(ROOT / "create_demo.py")], capture_output=True, text=True)
    assert result.returncode == 0
    assert "with two sample layouts" in result.stdout
    assert result.stderr == ""


def test_an_admin_is_never_the_demo_account(client):
    create_demo()
    db.execute("UPDATE users SET role = 'admin' WHERE email = ?", DEMO_EMAIL)
    with pytest.raises(SystemExit):
        create_demo()
    assert "Try the demo" not in client.get("/login").get_data(as_text=True)
    assert client.post("/demo-login").status_code == 404


def test_no_demo_button_without_the_account(client):
    assert "Try the demo" not in client.get("/login").get_data(as_text=True)
    assert client.post("/demo-login").status_code == 404
