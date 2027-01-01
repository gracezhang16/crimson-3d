"""Where things live on disk, as absolute paths.

A relative path such as "crimson3d.db" is looked up in whatever folder the
server was started from. `flask run` starts in the project folder, but a host
like PythonAnywhere may not. Building the paths from __file__ (this file's own
location) makes them correct everywhere.
"""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SESSION_DIR = ROOT / "flask_session"

# An absolute path starts with "/", so the full URL has four slashes:
# sqlite:////home/you/crimson-3d/crimson3d.db
DEFAULT_DATABASE_URL = f"sqlite:///{ROOT / 'crimson3d.db'}"


def database_url():
    """Return the database URL: CRIMSON3D_DB if it is set, else the default."""
    return os.environ.get("CRIMSON3D_DB", DEFAULT_DATABASE_URL)
