# Orb Academy: Boss Rush

A static, no-login study game for C1 Green Electronics: a 2D auto-fire,
dodge-and-shoot arcade shooter inspired by Mobile Legends' "Starfall
Breakout" mini-game, where defeating bosses asks quiz questions.

This is a **replacement** for this repo's earlier 3D parkour-arena version of
Orb Academy. The previous game is preserved outside this repo (a full backup
copy lives at `ITE-CW-Learn-parkour-backup` next to this project on disk, and
in a separate `ITE-CW-BossRush` working copy used during development).

## How it plays

1. **Notes first.** Read the level's notes before you're allowed into the
   arena.
2. **Auto-fire shooter.** Your starcraft fires upward automatically; you only
   control left/right movement (arrow keys / A-D, or on-screen buttons on
   touch devices) to dodge.
3. **Normal meteors** die in one hit and are worth 1 point each the first
   time you reach that kill count for a level.
4. **Bosses** spawn periodically. Defeating one pauses the game and asks a
   quiz question, picked at random from the level's questions you haven't
   yet answered correctly:
   - **Correct** → banked for good (2 points), and the question will never
     be asked again for that level.
   - **Wrong** → the question goes back into the pool and may be asked again
     (shuffled) after your next boss kill.
5. **3 lives**, lost only when a meteor or boss actually touches your ship
   (not from wrong answers).
6. **Levels never "complete."** The question bank can always grow later, so
   each level is an endless high-score mode: keep playing to answer more
   questions correctly and beat your previous best. The next level unlocks
   once this one's lifetime correct-answer count reaches
   `UNLOCK_THRESHOLD` (5), independent of how many questions that level
   actually has.
7. **Dying** (0 lives) ends the run early and shows a tally of that attempt;
   any points already banked during the run are kept, and you can try again
   for a higher score.

## Scoring model

Points are **cumulative and permanent per level**, never per single run:

- Each level tracks which questions have ever been answered correctly
  (`answers`, permanent — a question leaves the pool for good once answered
  correctly), the best normal-kill count ever reached in one run
  (`bestNormalKills`), and the best number of correctly-answered bosses
  reached in one run (`bestBossCorrect`, shown in the UI as "X / ∞ questions
  answered (best run)").
- `answers` and `bestNormalKills` only ever go up, so a new attempt can only
  add points for progress beyond what was already earned — it can't
  "re-earn" something from a previous attempt, and quitting mid-run keeps
  whatever was already banked.
- Once every question currently in a level's content has been answered
  correctly at least once, bosses still spawn and die on defeat — they just
  don't ask a question anymore (there's nothing left to ask) until more
  questions are added to that level's content later.

## Architecture

- **No server, no accounts, no database.** Everything runs in the browser
  and is hosted for free on GitHub Pages.
- Progress (points, skins, per-level answers/best runs) is saved with the
  browser's `localStorage`, on that one device/browser only, under the key
  `orb-academy-bossrush-v1`.
- **Engine**: a small custom 2D `<canvas>` shooter (`arena.js`).
- **Answers are hashed, not hidden.** Each question stores a SHA-256 hash of
  `level:question:correctChoice:salt` instead of the plain correct index, so
  casually reading `content.js` does not reveal the answer. This is **not
  real security** — a student who opens browser dev tools could hash each of
  the 2-3 choices themselves in seconds and find the match.

## Local preview

```
python -m http.server 8000
```

Then open `http://127.0.0.1:8000/`. Needs a local server (not a `file://`
URL) because of ES module `import`s.

## Editing study content

1. Edit `tools/content_source.py` (plain Python, plaintext correct answers —
   this file is a local editing aid and is never shipped to students).
2. Run `python tools/build_content.py` from this folder.
3. This regenerates `content.js` with fresh SHA-256 hashes.
4. Commit and push both files.

## Deploying to GitHub Pages

Already deployed: push to this repo's `main` branch and GitHub Pages
publishes it automatically (no build step). `.nojekyll` is already present
so files are served as-is.

## Known rough edges

- Difficulty (spawn rate, enemy speed, boss hit points, kills-per-boss) is a
  first pass and not yet tuned with real students.
- No sound effects or animations beyond basic shapes.
- The canvas is a fixed logical resolution (480×640) scaled by CSS; it has
  not been tuned for very small or very wide phone screens beyond basic
  responsiveness.
