"""Create the shared demo account for the public site, or reset it.

Usage:
    python create_demo.py

Visitors enter it with the "Try the demo" button on the login page. Everyone
shares the one account, so run this again whenever it has become untidy: it
deletes the demo account's layouts and puts the sample ones back. Other
accounts are never touched.

Everything here is invented. The account is an ordinary student, never an
admin, and its password is random and never shown, so the button is the only
way in.
"""

import secrets
import sys

from werkzeug.security import generate_password_hash

from helpers import DEMO_EMAIL, db, run_in_transaction
from init_db import DEMO_DORM

DEMO_SUITE = "D-202"  # invented; not one of the --demo-users suites
SUITE_TYPE = "Two-bedroom suite (sample)"
SINGLE_TYPE = "Single (sample)"


def sample_type(name):
    """Return the row (id, dorm_id) of a Demo Hall sample suite type."""
    rows = db.execute(
        "SELECT suite_types.id, suite_types.dorm_id FROM suite_types "
        "JOIN dorms ON dorms.id = suite_types.dorm_id WHERE dorms.name = ? AND suite_types.name = ?",
        DEMO_DORM, name,
    )
    if not rows:
        sys.exit(f"{DEMO_DORM}: {name} is missing. Run `python init_db.py --samples-only` first.")
    return rows[0]


def copy_default_layout(user_id, type_id, name):
    """Save a copy of a suite type's default layout for the user; return its id."""
    layout_id = db.execute(
        "INSERT INTO layouts (user_id, suite_type_id, name) VALUES (?, ?, ?)", user_id, type_id, name
    )
    db.execute(
        "INSERT INTO placements (layout_id, furniture_id, label, width, depth, height, x, y, rotation) "
        "SELECT ?, furniture_id, label, width, depth, height, x, y, rotation FROM placements "
        "WHERE layout_id = (SELECT id FROM layouts WHERE suite_type_id = ? AND is_default = 1)",
        layout_id, type_id,
    )
    return layout_id


def create_demo():
    """Create or reset the demo account and return its user id."""
    suite, single = sample_type(SUITE_TYPE), sample_type(SINGLE_TYPE)
    password_hash = generate_password_hash(secrets.token_urlsafe(32))
    users = db.execute("SELECT id, role FROM users WHERE email = ?", DEMO_EMAIL)
    if users and users[0]["role"] != "student":
        sys.exit(f"{DEMO_EMAIL} is an admin. The public demo account must be a student; nothing was changed.")

    def save():
        if users:
            user_id = users[0]["id"]
            db.execute("UPDATE users SET hash = ? WHERE id = ?", password_hash, user_id)
            db.execute("DELETE FROM layouts WHERE user_id = ?", user_id)
            db.execute("DELETE FROM assignments WHERE user_id = ?", user_id)
        else:
            user_id = db.execute("INSERT INTO users (email, hash) VALUES (?, ?)", DEMO_EMAIL, password_hash)

        rooms = db.execute(
            "SELECT id FROM suites WHERE dorm_id = ? AND number = ?", suite["dorm_id"], DEMO_SUITE
        )
        suite_id = rooms[0]["id"] if rooms else db.execute(
            "INSERT INTO suites (dorm_id, number, suite_type_id) VALUES (?, ?, ?)",
            suite["dorm_id"], DEMO_SUITE, suite["id"],
        )
        db.execute("INSERT INTO assignments (user_id, suite_id) VALUES (?, ?)", user_id, suite_id)

        copy_default_layout(user_id, suite["id"], "Move-in day")
        layout_id = copy_default_layout(user_id, single["id"], "Single with a rug")
        # A rug in the middle of the 114 x 150 in room gives the shopping list
        # something to show. Rugs never collide with other furniture.
        db.execute(
            "INSERT INTO placements (layout_id, furniture_id, x, y, rotation) "
            "SELECT ?, id, 57, 75, 0 FROM furniture WHERE slug = 'rug-5x8'", layout_id,
        )
        return user_id

    return run_in_transaction(save)


if __name__ == "__main__":
    from app import app

    # cs50.SQL stays connected after a transaction until a Flask "app context"
    # ends. The website always has one; a script has to open its own. Without
    # it, Python prints a confusing error as it exits.
    with app.app_context():
        create_demo()
    print(f"{DEMO_EMAIL} is ready: a student in {DEMO_DORM} {DEMO_SUITE} with two sample layouts.")
    print('Visitors enter with the "Try the demo" button on the login page.')
