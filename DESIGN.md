# Crimson3D: Design

A technical tour for a programmer who knows CS50 but hasn't seen our code. For installing and using the site, see `README.md`.

## Overview

Crimson3D is a Flask app with a SQLite database and two browser programs: a **3D planner** (three.js) and a **2D suite builder** (SVG). All three parts share one data format: a suite described in inches as JSON, which we call "the contract".

```
 Browser:   Jinja pages        planner (three.js)        builder (SVG)
                 │ forms               │ fetch() JSON          │ form + hidden JSON field
 Server:    pages.py            api.py (/api)            admin.py (/admin)
                 └──────── helpers.py (db, auth, transactions) ────────┘
                           geometry.py (validates the contract)
                                       │
                                  crimson3d.db  ◄── init_db.py ── seed/*.json
                                       └──────── export_rooms.py ──►
```

**Server.** `app.py` creates the app and registers three blueprints, one per teammate's area:
- `pages.py`: HTML pages (search, dorm and facts pages, the planner page, My layouts, share links, the shopping list, login)
- `api.py`: JSON for the planner (`GET /api/types/<id>`, `GET /api/furniture`, and create/read/update/delete under `/api/layouts`)
- `admin.py`: the builder, publishing, dorms, suites and student assignments, the furniture catalog, default layouts

`helpers.py` holds what they share:
- the `cs50.SQL` connection
- the decorators `login_required`, `api_login_required` and `admin_required`
- `current_user()`
- `run_in_transaction`
- `VISIBLE_TYPE`, the SQL condition that hides drafts from non-admins

`geometry.py` is pure Python, with no Flask and no database. Its validators (`validate_suite`, `validate_placements`) check every suite and layout before it reaches the database.

**Database** (`schema.sql`):

| Table | What it stores |
| --- | --- |
| `users`, `dorms` | Accounts (with a `role`, student or admin) and buildings. |
| `suite_types` | A kind of suite. Its whole shape is JSON text in `geometry`. `status` is draft or published. |
| `suites`, `assignments` | Real suite numbers, and which student lives in which. `assignments.user_id` is the primary key, so each student has one suite. |
| `furniture` | The catalog. Each item's `slug` never changes, because the planner picks a 3D shape by it. |
| `layouts`, `placements` | A saved arrangement, and one row per item in it: catalog id (or label and size for a custom item), centre `x`, `y`, and `rotation`. |

**Browser.** All JavaScript is plain ES modules. An **import map** in `layout.html` maps `"three"` to the vendored `static/vendor/three/three.module.js`, so there is no bundler.
- `static/js/shared/` is used by both programs: `geometry.js` (the JavaScript twin of `geometry.py`'s helpers) and `api.js` (`apiFetch`, a `fetch` wrapper that turns `{"error": ...}` replies into readable errors).
- In the planner, `main.js` reads settings from `data-*` attributes on the page and loads the suite and catalog in parallel. It connects:
  - `room.js`: builds walls, doors and windows from the geometry
  - `layout.js`: the single source of truth for what's placed and selected
  - `interaction.js`: raycasting and dragging
  - `rules.js`: pure placement rules (footprints, `evaluate` for issues such as "Blocks the door", `nearestFreeSpot`, `shoppingList`)
  - `furnish.js`: auto-places Harvard furniture when a suite has no default layout
- In the builder, `state.js` converts between form values and suite JSON (`buildSuite`, `geometryToForm`) and `preview.js` draws the live SVG.

**Tests.** `pytest` (about 400 tests) covers routes, permissions, the API and validation. `node --test` (about 200 tests) covers the pure JavaScript modules, which can run under Node because they import neither three.js nor the DOM.

## Key design decisions

### 1. A suite is one JSON document in one column

`suite_types.geometry` holds the suite as JSON: a ceiling height and a list of rooms. Each room has an outline (corner points in inches, clockwise) and features placed by **wall number and offset from that wall's left corner**:

```json
{"version": 2, "units": "in", "ceiling": 96,
 "rooms": [{"name": "Bedroom", "kind": "bedroom",
            "outline": [[0, 0], [130, 0], [130, 150], [0, 150]],
            "features": [{"kind": "door", "wall": 2, "offset": 20, "width": 32, "height": 80}]}]}
```

**Alternatives:** separate `rooms`, `walls` and `features` tables, or features at absolute x/y positions.
**Why:** the suite is always read, edited and validated as a whole. Checking whether two rooms overlap or a window is wider than its wall needs all of it at once, so tables would mean joins just to rebuild the object the browser wants. Wall plus offset matches how we measured ("the window starts 40 inches from the left corner"), and a door can never drift off its wall.
**Tradeoff:** SQL can't look inside the shape, so facts like floor area are computed in Python (`pages.room_facts`), and the database can't enforce the format. That job falls entirely to `geometry.py`.

### 2. The contract is written twice and held together by shared tests

The server is the gatekeeper:
- `admin.read_suite_type_form` runs `validate_suite` on every save.
- Publishing validates the suite again.
- `api.py` runs `validate_placements` on every layout save.
- `init_db.py` refuses a bad seed file.

The builder repeats the checks in JavaScript (`state.featureProblems`), so admins see "Window 1 is wider than wall B (80 in on a 60 in wall)." as they type.
**Alternatives:** server-only checks (errors appear only after submitting), or browser-only checks (anyone could send bad JSON straight to the server).
**Why:** we wanted instant feedback *and* a server that never trusts the browser. To stop the two copies drifting apart, `tests/fixtures/feature_cases.json` and `outline_cases.json` list cases with their exact expected messages, and both `pytest` and `node --test` check against the same files.
**Tradeoff:** every rule change means editing two languages. Collision rules (overlaps, blocked doors) live only in JavaScript, so the server accepts a layout where the bed blocks the door. We treat that as a planning warning, not bad data.

### 3. Suites instead of rooms, partway through

Our proposal modelled single rooms. Harvard assigns first-years to suites, and students want to move a desk from a bedroom into the common room, so we renamed the tables (`room_types` became `suite_types`) and moved the format to version 2: up to 8 rooms on one shared floor plan. `validate_suite` checks each room with the old rules, then checks that no two rooms overlap. They may share a wall or leave a gap.
**Alternatives:** keep rooms and add a "Move to…" button, or postpone until after the deadline.
**Why:** it's what students actually need, and the planner already handled any polygon. We did it in steps: a pure rename (checked by the existing tests), then the format, then the planner, then the builder.
**Tradeoff:** it touched almost every file. Walls between rooms had to be found automatically (`roomMath.insideWalls` treats two walls as one when they face each other within 12 inches along at least 80% of their length), and an unusual floor plan could fool that rule.

### 4. Layouts point at the catalog, and a default layout is just a layout with no owner

A catalog placement stores only `furniture_id`, position and rotation, and its size comes from `furniture`. A suite type's starting arrangement is a `layouts` row with `user_id IS NULL AND is_default = 1`.
**Alternatives:** a JSON column per layout, copying sizes into each placement, or a separate default-layout table.
**Why:** fixing the bed's size in the catalog fixes it in every saved layout at once, which matters because our furniture measurements were still changing. A default layout being an ordinary layout meant saving, validation and export needed no special cases. Rows also make the shopping list a single `GROUP BY` query, and let the catalog editor refuse to delete an item that layouts still use.
**Tradeoff:** resizing an item can make old layouts overlap. We don't move anyone's furniture; the planner flags the clash instead. Every layout route must also tell owned layouts from default ones, so `api.owned_layout` returns 404 for a missing or hidden layout and 403 for anyone else's, default layouts included.

### 5. No build step, with logic kept apart from drawing

three.js and Bootstrap are vendored in `static/vendor/` and loaded as native modules.
**Alternatives:** React or a bundler such as Vite (which would need Node just to run the site), or a CDN (no internet at the showcase).
**Why:** the site must run in cs50.dev with only `pip install` and `flask run`. Everything with real logic (`rules.js`, `roomMath.js`, `furnish.js`, `shared/geometry.js`) avoids three.js and the DOM, so `node --test` can check collisions and wall maths without a browser. Only the thin drawing modules touch three.js. The planner also draws frames only when something changes (`scene.requestRender`), so an idle page uses no CPU.
**Tradeoff:** no TypeScript or minification, imports must be full paths ending in `.js`, and upgrading three.js means copying files by hand.

### 6. `seed/` is the source of truth

Suites are built in the admin builder, exported to `seed/suites/*.json` by `export_rooms.py`, and committed to git. `init_db.py` rebuilds the database from those files, and `crimson3d.db` is git-ignored.
**Why:** three people changed data at once. JSON files merge and diff in git, and a database file doesn't. Exporting an unchanged database writes identical files (there is a test for this), so `git diff seed/` shows only real changes.
**Tradeoff:** accounts and saved layouts aren't exported, so a rebuild loses them.

**What we left out:**
- CSRF tokens, in the version we submitted: it relied on `SameSite=Lax` cookies, as CS50 Finance does. We added them (`csrf.py`) on 2027-01-01 for the public demo.
- Angled walls. The builder allows right angles only.
- A hinge side for doors. Adding one would change the contract, so doors always hinge on the left as seen from inside.

## A challenge we overcame: the "second image" while dragging

**Symptom.** In Safari, pressing and holding on the 3D view and then dragging sometimes put a second, layered copy of the view on top of the real one. Our automated end-to-end checks in headless Chrome never showed it.

**Cause.** The copy wasn't drawn by our code at all. It was the browser's **native drag-and-drop**, the feature that lets you drag an image or selected text out of a page. A press-and-hold makes Safari start a drag, and so does a selection in the view (a double-click selected the HTML wall labels laid over the canvas). The browser then dragged a snapshot of the canvas while our own pointer handlers kept moving the real scene, so two images moved at once. It also explained why our tests missed it: headless Chrome's simulated mouse never starts a real drag-and-drop.

**Fix.** The 3D view can't be selected (`user-select: none`, no iOS long-press menu), and the canvas can't be dragged (`draggable="false"`, `-webkit-user-drag: none`). As a backstop for browsers that ignore that CSS, `planner/main.js` cancels any `dragstart` inside the view. Since the bug couldn't be reproduced automatically, we checked the fix by its effects (the computed styles and a cancelled `dragstart`) and confirmed that press-and-hold still turns the view and moves furniture.

A smaller lesson came from our Canaday suite, whose windows drew almost on the floor. The planner was right: the data said `"sill": 2`. The builder's column just said "Sill", so 2 had been typed meaning feet. We fixed the data, then fixed the cause: the column now reads "Sill (in up)", a window gets sensible defaults, and a sill under 12 inches shows a warning.

## Looking back

**What we'd do differently**
- **Measure a real suite before fixing the format.** We designed around single rooms and had to switch to suites mid-project, which touched almost every file.
- **Measure the furniture early.** The Harvard furniture sizes in `seed/furniture.json` are still placeholders, and every "will it fit?" answer depends on them.
- **Keep tests independent of real data from the start.** Our tests build their database from `seed/`. When we exported our first measured suite, 10 tests that hard-coded the sample data's counts failed, and we had to rewrite them to read counts from the database.
- **Prototype interactions on paper.** We built dragging rooms around in the builder, found it awkward, and reverted it in favour of typed positions.

**What we'd add with more time**
- More measured suites, through an "Add my room" form that admins review and publish.
- Door hinge sides and angled walls.
- A way to move furniture between rooms without the Shift key, for keyboard and phone users.
- Real 3D furniture models and 360° photos.
- A side-by-side layout comparison.

## AI disclosure

**Tools.** We used one AI tool: **Claude Code**, Anthropic's coding assistant, running in VS Code. We used it to write most of the code and its tests, to learn the parts CS50 didn't cover (three.js, raycasting, SVG, import maps, `fetch`), to debug, and to draft our documentation. Before it wrote any code, we set out the project in `SPEC.md` (data format, database schema, routes, milestones). We also wrote working rules for it in `CLAUDE.md`: plan before coding, explain anything not covered in CS50, ask us about any product decision rather than guess, and record non-obvious choices in `docs/decisions.md`. 56 of our 57 commits were made with Claude Code.

**How we worked.** Claude Code built each milestone of the server, the 3D planner and the admin builder from the spec. For each one it proposed a plan first. We decided how the product should behave. When there was a choice, it described the alternatives and we picked one. We then tested each feature in the browser and asked for changes.

**Three representative examples**

1. **Switching from single rooms to suites (used, then modified).** We realised that Harvard assigns first-years to suites, and asked how to support several bedrooms and a common room. Claude Code offered three options:
   - one connected floor plan for the whole suite
   - showing rooms one at a time with a "Move to…" button (about half the work)
   - waiting until after the deadline

   We chose the connected floor plan. It changed the data format and rebuilt the planner and builder in four steps, using the test suite to check each one. We kept the result, but after seeing the first version, which had low walls between rooms, we asked for full-height walls and a "Rooms" picker instead.
2. **Dragging rooms in the builder (rejected).** We asked to arrange a suite's rooms by dragging them around the 2D preview. Claude Code built it, with rooms snapping one wall-thickness apart. When we tried it, it was more awkward than typing positions with "Place east of / south of", so we had it reverted (commit `f9565d6`). We kept only a small bug fix found along the way.
3. **Solid furniture (modified twice).** We asked that furniture stop passing through other furniture, and it built that: a dragged piece stopped against others and slid along them. In use, moving something across a crowded room meant steering around everything. From the alternatives it suggested, we chose a different behaviour: pieces pass over each other while being dragged (turning see-through) and slide to the nearest free spot when dropped. Later we asked for solid walls, and chose holding Shift to move furniture into another room over a "Move to room" button.

**What is substantially AI-generated.** Most of the code was written by Claude Code to our specification and direction:
- the Python server (`app.py`, `pages.py`, `api.py`, `admin.py`, `helpers.py`, `geometry.py`, `init_db.py`, `export_rooms.py`)
- the JavaScript planner and builder
- the templates, the CSS and the tests

What is ours:
- the idea and the proposal
- the specification and the product decisions recorded in `docs/decisions.md`
- measuring the rooms and entering them in the builder (such as our Canaday suite)
- testing in the browser and reporting bugs
- the video
