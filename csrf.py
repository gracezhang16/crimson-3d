"""Protection against cross-site request forgery (CSRF).

The attack: you are logged in here, then visit a hostile page whose hidden form
posts to our site. Your browser attaches your login cookie, so the request
looks like yours. The defence: every page we send includes a secret token that
is also kept in your session. A hostile page can make your browser send a
request, but it can't read our pages, so it can't know the token.

Every POST, PUT, PATCH and DELETE is checked in one place, so a new route is
protected without anyone having to remember. Forms send the token as a hidden
"csrf_token" field; apiFetch() (static/js/shared/api.js) sends it as a header.
"""

import hmac
import secrets

from flask import current_app, request, session

from helpers import apology, json_error

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}  # these must never change anything
MESSAGE = "This page is out of date. Reload it, log in again if asked, and try once more."


def csrf_token():
    """Return this session's token, creating it the first time it is needed."""
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


def check_csrf():
    """Stop a state-changing request that doesn't carry the session's token.

    Flask runs this before every route. Returning None lets the request
    continue; returning a response sends that instead.
    """
    if request.method in SAFE_METHODS or request.endpoint is None:
        return None  # no endpoint means no route matched: Flask will answer 404 or 405
    if not current_app.config["CSRF_ENABLED"]:
        return None

    expected = session.get("csrf_token", "")
    sent = request.headers.get("X-CSRF-Token") or request.form.get("csrf_token") or ""
    # compare_digest takes the same time however much matches, so timing gives
    # nothing away. It needs bytes, because text may hold non-ASCII characters.
    if expected and hmac.compare_digest(sent.encode(), expected.encode()):
        return None

    if request.path.startswith(("/api/", "/admin/api/")):
        return json_error(MESSAGE, 400)
    return apology(MESSAGE, 400)


def init_csrf(app):
    """Turn the check on for the whole app and give templates csrf_token()."""
    app.config.setdefault("CSRF_ENABLED", True)  # only the tests switch it off
    app.before_request(check_csrf)
    app.jinja_env.globals["csrf_token"] = csrf_token
