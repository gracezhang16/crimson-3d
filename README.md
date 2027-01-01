# Crimson3D

**By Hannah Wang, Claire Yu, and Grace Zhang** · CS50 Final Project, Fall 2026

Crimson3D is a website for incoming Harvard first-years. It shows them a to-scale 3D model of their dorm suite and lets them arrange furniture in it before move-in, so they can check what fits and what to buy before they arrive. A student picks a dorm and a suite type, reads a facts page (dimensions, ceiling height, bathroom, who measured it and when), and then opens the suite in a 3D planner. The planner draws the bedrooms and common room from stored measurements, with their doors, windows, closets and radiators, plus the Harvard-issued furniture as correctly sized blocks. Students can drag, rotate and flip furniture, move it from room to room, add things they plan to buy, and type in the size of anything else to see whether it fits. Pieces turn orange when they block a door or closet, overlap, or cross a wall.

The site has three kinds of user:

| Role | What they can do |
| --- | --- |
| **Visitor** (not logged in) | Browse and search dorms, read facts pages, and use the full 3D planner. Cannot save. |
| **Student** (registered) | Everything above, plus saving several named layouts, sharing a read-only link, and printing a shopping list. A student who has been assigned a suite sees **My suite** in the navbar. |
| **Admin** | Builds suite types in 2D from measurements, with a live preview, publishes them, sets each suite's default furniture layout, assigns students to suites, and edits the furniture catalog. |

We built a measured 3D model, not a set of 360° photos, because only a model lets you move furniture and check whether your own things will fit. Each suite is stored as data (room outlines in inches plus a list of doors, windows and closets), so an admin can add a suite without anyone writing new code.

*Crimson3D is an unofficial student project and is not affiliated with Harvard University. The demo accounts are invented students, not real housing assignments.*

## Live demo

**Try it:** https://crimson3d.pythonanywhere.com. Click **Log in**, then **Try the demo**; no sign-up needed. The demo contains only our invented sample suites, and everyone shares the demo account.

## Video

**Video:** https://www.youtube.com/watch?v=ADMoGf0S_sE

## Requirements

Crimson3D needs only Python and `pip`, which **cs50.dev** (the CS50 Codespace) already has, so it runs there or on your own computer. You need:

| What | Version / notes |
| --- | --- |
| Python 3 and `pip` | Python 3.9 or newer. We developed it with Python 3.14. |
| Python packages | `cs50`, `Flask`, `Flask-Session`, `pytest`, all installed from `requirements.txt` (tested with Flask 3.1.3, Flask-Session 0.8.0, cs50 9.5.0). |
| A web browser with WebGL | Any current Chrome, Safari, Firefox or Edge. Without WebGL the planner shows an error message in place of the 3D view. |
| Node.js *(optional)* | Only needed to run the JavaScript tests (we used Node 24). The site itself does not need it. |

You do **not** need an internet connection, API keys or any CDN: three.js 0.170.0, Bootstrap 5.3.3 and the fonts are all included in `static/vendor/`.

## Setup

Type these commands in a terminal (in cs50.dev, the terminal at the bottom of VS Code).

1. Go into the project folder:

   ```bash
   cd crimson-3d
   ```

2. Install the Python packages:

   ```bash
   pip install -r requirements.txt
   ```

3. Create an admin account so you can try the admin side. Use any email; it doesn't have to be real:

   ```bash
   python create_admin.py admin@example.com
   ```

   It asks for a password twice (at least 6 characters). **Nothing appears on screen while you type**; that is normal. When it finishes it confirms that the account is an admin.

That's all. The submitted database, `crimson3d.db`, already contains the dorms, suite types and furniture catalog, so you don't need to create it.

### Optional: start from a fresh database

If you'd like a clean database with three ready-made demo student accounts, run:

```bash
python init_db.py --demo-users
python create_admin.py admin@example.com
```

> **Warning:** `init_db.py` **deletes `crimson3d.db`** and rebuilds it from the files in `seed/`. Any accounts and layouts you created are lost.

`init_db.py` prints `Loaded 11 furniture items`, one `Loaded ...` line per suite, and then three demo logins with their passwords, for example:

- `demo1@example.com`: assigned to suite **D-101** (Demo Hall single)
- `demo2@example.com`: assigned to suite **D-201** (Demo Hall two-bedroom suite)
- `demo3@example.com`: no suite assigned

The passwords are random and **change every time you rebuild**, so copy them from the terminal. Run `create_admin.py` again afterwards, because the rebuild removes your admin account too.

## Configuration

**There is nothing you need to configure.** There are no API keys, and the defaults work in cs50.dev and on a laptop.

Three optional environment variables exist, and you can ignore them while grading:

- `SECRET_KEY` is Flask's secret key. Without it, the app uses a built-in development key, which is fine locally. A public site must set a real one.
- `CRIMSON3D_DB` sets the database location (default: `crimson3d.db` in the project folder). Our tests use it, and a deployed site can.
- `CRIMSON3D_PRODUCTION=1` is only for a public site. The app then refuses to start without a real `SECRET_KEY`, turns debug off, and sends the login cookie over HTTPS only.

## Running

From the project folder, run:

```bash
flask run
```

Then open **http://127.0.0.1:5000** in your browser. In cs50.dev, click the link in the pop-up that offers to open the forwarded port (or open the **Ports** tab and click the globe icon next to port 5000).

When it works you'll see the Crimson3D home page headed **"Plan your dorm room *before* you buy anything."**, with a search box and a list of dorms below it. To stop the server, press **Ctrl+C** in the terminal.

### Running the tests (optional)

```bash
pytest                          # Python tests: routes, API, admin, geometry checks
node --test tests/*.test.mjs    # JavaScript tests: room geometry, furniture rules, saving
```

## Using Crimson3D

This tour covers the main features in about 10 minutes. It works with the submitted database or a fresh one.

### 1. Browse as a visitor (no account needed)

1. On the home page, type **double** in the search box, or click a dorm in the list (e.g. **Canaday**, or **Demo Hall**, which holds our invented sample suites).
2. Click a suite type to open its **facts page**: each room's dimensions in feet and inches, floor area, ceiling height, bathroom type, and who measured it and when.
3. Click **Open in 3D**. The walls rise and the furniture drops into place. That's an intro animation, not a bug.

### 2. Try the 3D planner

| To… | Do this |
| --- | --- |
| Look around | Drag on empty space to orbit; scroll or pinch to zoom. Walls nearest the camera shrink to short stubs so you can see inside. |
| See it from above | Click **Floor plan**. In a suite with several rooms, use **Rooms** to jump to one room. |
| Move furniture | Drag a piece along the floor. It snaps flush to walls, can't be pushed through a wall, and slides to the nearest free spot if you drop it on top of something. Hold **Shift** while dragging to carry it through a doorway into another room. |
| Rotate, flip, delete | Click a piece to select it, then use the toolbar or the keys **R** (rotate 90°), **F** (flip 180°) and **Delete**. Arrow keys nudge it 1 inch (**Shift**+arrow: 6 inches). **Esc** deselects. |
| Open a door | Click the door to swing it open or shut. |
| Add furniture | Pick an item from **Harvard furniture** or **Things to buy** (rug, mini fridge, futon, storage bin). |
| Check your own item | In **Will it fit?**, type a name and its size, e.g. *Armchair*, 36 × 36 × 28 in, and place it. |
| Spot problems | A piece turns **orange** and the status pill explains why if it blocks a door, closet or radiator, overlaps another piece, or crosses a wall. |

As a visitor you'll see **Log in to save this layout** in place of a Save button.

### 3. Save and share as a student

1. Click **Register** in the navbar and sign up with any email and a password of at least 6 characters.
2. Open any suite in 3D, move some furniture, and click **Save**. Make another change and click **Save as new** to keep both versions. If you try to leave with unsaved changes, the page warns you.
3. Click **My layouts** in the navbar. From there you can **Open**, **Rename** or **Delete** a layout.
4. Click **Share a read-only link**, copy the link, and open it in a private/incognito window. Anyone can view the layout there, but nobody can change it. Back in **My layouts**, click **Stop sharing**, and the link stops working.
5. Click **Shopping list** next to a layout for a printable list of the things you added to buy (Harvard-issued furniture is left off, since it's already in the room).

### 4. Build and publish a suite as an admin

Log out, then log in with the admin account you made in Setup. Click **Admin** in the navbar.

1. **Suite types → New suite type.** Choose a dorm and a name, then build the rooms:
   - Each room has a tab. A room can be a **rectangle** (width and depth) or a **Custom shape**, entered by walking the walls or with **Draw it on the preview**.
   - Add a second room and place it east or south of the first.
   - Add a door or window to a wall and watch it appear on the live 2D preview. An impossible value (say, a window wider than its wall) turns red and explains why.
   - Click **Preview in 3D** to check it, then **Publish**. It now appears on the public dorm page.
2. **Default layout.** On the **Suite types** page, click **Default layout** next to the suite type you published, arrange the furniture, and click **Save default layout**. This is what visitors see when they first open it.
3. **Suites.** Use **Add a suite** to create one (e.g. *D-301*) of that suite type, then use **Assign a student** to link the student account you registered in step 3 by its email. Log in as that student again: **My suite** now appears in the navbar and opens their suite.
4. **Furniture catalog.** Change an item's size (say, make the bed longer) and reopen any planner: the change shows up everywhere.
5. **Dorms** adds a new dorm. **Export to seed files** writes the published suites and the catalog back to `seed/`, so they survive a database rebuild.

## Known limitations

- Furniture turns in 90° steps only, and sizes are stored to the nearest inch.
- The Harvard-issued furniture sizes are placeholders until we finish measuring the real pieces.
- The 3D planner needs WebGL. The browsing pages work on a phone, but the planner is easiest to use on a laptop.
