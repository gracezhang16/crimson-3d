"""CSRF protection (csrf.py), with the check switched on as on the real site."""

import re
from pathlib import Path

import pytest
from werkzeug.security import generate_password_hash

from app import app
from create_demo import create_demo
from helpers import db

TEMPLATES = Path(__file__).resolve().parent.parent / "templates"
CHANGES = {"POST", "PUT", "PATCH", "DELETE"}


@pytest.fixture
def secure(client, monkeypatch):
    """The usual test client, but with CSRF checking on."""
    monkeypatch.setitem(app.config, "CSRF_ENABLED", True)
    return client


def log_in(client, role="student", token="right-token"):
    user_id = db.execute(
        "INSERT INTO users (email, hash, role) VALUES (?, ?, ?)",
        f"{role}@example.com", generate_password_hash("test-password"), role,
    )
    with client.session_transaction() as session:
        session["user_id"] = user_id
        session["csrf_token"] = token
    return user_id


def changing_routes():
    """Every (method, path) in the app that can change something, with ids set to 1."""
    return sorted(
        (method, re.sub(r"<[^>]+>", "1", rule.rule))
        for rule in app.url_map.iter_rules() for method in rule.methods & CHANGES
    )


def test_the_check_is_on_unless_a_test_turns_it_off():
    from flask import Flask
    from csrf import init_csrf
    fresh_app = Flask("fresh")
    init_csrf(fresh_app)
    assert fresh_app.config["CSRF_ENABLED"] is True


@pytest.mark.parametrize("method, path", changing_routes())
def test_every_changing_route_needs_the_token(secure, method, path):
    log_in(secure, role="admin")
    for headers in ({}, {"X-CSRF-Token": "wrong"}, {"X-CSRF-Token": "é"}):
        response = secure.open(path, method=method, headers=headers)
        assert response.status_code == 400
        assert "out of date" in response.get_data(as_text=True)
        assert response.is_json == ("/api/" in path)


def test_a_session_without_a_token_is_refused(secure):
    assert secure.post("/login", data={"csrf_token": ""}).status_code == 400


def test_the_header_is_accepted(secure):
    log_in(secure)
    type_id = db.execute("SELECT id FROM suite_types WHERE name = 'Single (sample)'")[0]["id"]
    response = secure.post("/api/layouts", headers={"X-CSRF-Token": "right-token"},
                           json={"type_id": type_id, "name": "Mine", "placements": []})
    assert response.status_code == 201


def page_token(client, path):
    page = client.get(path).get_data(as_text=True)
    return re.search(r'name="csrf_token" value="([^"]+)"', page)[1]


def test_register_log_out_and_log_in_through_the_real_forms(secure):
    account = {"email": "new@example.com", "password": "secret-1", "confirmation": "secret-1"}
    token = page_token(secure, "/register")
    assert secure.post("/register", data={**account, "csrf_token": token}).status_code == 302
    assert page_token(secure, "/") != token      # logging in starts a new token
    assert secure.post("/logout", data={"csrf_token": page_token(secure, "/")}).status_code == 302
    assert secure.get("/layouts").status_code == 302
    account["csrf_token"] = page_token(secure, "/login")
    assert secure.post("/login", data=account).status_code == 302
    assert secure.get("/layouts").status_code == 200


def test_the_demo_button_works_through_the_real_form(secure):
    create_demo()
    token = page_token(secure, "/login")
    assert secure.post("/demo-login", data={"csrf_token": token}).status_code == 302
    assert secure.get("/layouts").status_code == 200


def test_every_post_form_contains_the_token():
    forms = 0
    for template in TEMPLATES.rglob("*.html"):
        for form in re.findall(r"<form\b.*?</form>", template.read_text(), re.DOTALL):
            if 'method="post"' in form:
                forms += 1
                assert 'name="csrf_token" value="{{ csrf_token() }}"' in form, template
    assert forms >= 14


def test_logout_is_not_a_link(secure):
    assert secure.get("/logout").status_code == 405


def test_visitors_get_no_session_until_they_open_a_form(secure):
    assert "Set-Cookie" not in secure.get("/").headers
    assert "csrf-token" not in secure.get("/").get_data(as_text=True)
    log_in(secure)
    assert '<meta name="csrf-token" content="right-token">' in secure.get("/").get_data(as_text=True)
