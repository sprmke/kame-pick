---
name: verify-kame-pick
description: Launch this worktree's Kame Pick on local Supabase with seed data, sign in as the seeded recruiter, drive it like a user and capture screenshots. Use to prove a UI or flow change works in the real app before review.
---

# verify-kame-pick

`control.mjs` is a small CLI on the repo's `playwright-core` (pinned to the Chromium build already installed on
this Mac; never run `playwright install`). Each command prints one JSON object; `"ok": false` exits 1 with `error`
and `hint`. From the worktree root: `C=.cursor/skills/verify-kame-pick/control.mjs`, then `node $C --help`. Feature
map: [features/README.md](features/README.md).

## Launch

`node $C up`. Run it in the background or with a 15 minute timeout: the first start pulls Docker images and can take
several minutes; later starts take about a minute. A second `up` in the same worktree waits for the first one
instead of starting another. `up` on a ready instance reuses it (`"reused": true`) after applying migrations and the
seed again, passing `doctor` and signing the browser back in.

What `up` does, in order:

1. Claims `.local/verify/state.json` (exclusive create, so two `up`s cannot both start).
2. Starts local Supabase from `supabase/config.toml` if it is not running (`supabase start` with only the
   database, auth, REST, storage and the Kong gateway; log `.local/verify/supabase.log`). It refuses
   unless the API is `http://127.0.0.1:54431` (the `[api] port` in `supabase/config.toml`) and the database URL is
   loopback.
3. Applies pending migrations (`supabase migration up --local`) and runs `supabase/seed.sql` itself (safe to
   rerun). The Supabase CLI's own seeding is off in `supabase/config.toml`, so no CLI or Branching path applies this
   public-password seed to a hosted project.
4. Starts Vite on the first free port in 3300 to 3399, starting from this worktree's sticky port, with the local
   Supabase URL, keys and `DATABASE_URL` set for that process only. The skill never reads `.env.local`, and every
   Supabase, database, Google OAuth client, GitHub and token variable is overridden or blanked for the process. Log: `.local/verify/vite.log`.
5. Returns `ok: true` only after `/login` answers 200, the app serves the local `VITE_SUPABASE_URL`, the seeded user
   signs in through `/login` and `/candidates` lists the seed applicant "Ana Seed". The browser stays signed in.

On any failure `up` stops what it started and removes the state file; read the log it names.

## Doctor

`node $C doctor` is read-only. Drive only when `ok` is true. Checks: `up` finished; the recorded Vite PID is alive
with the same start time and folder; the port's listener is in its process group; local Supabase runs on
127.0.0.1:54431; the served `VITE_SUPABASE_URL` is that URL; `/login` answers 200; the test user signs in; the seed
has 3 candidates. `browser` is informational (the next browser command starts it).

## Drive

```bash
node $C login                          # verify@kame-pick.test, through the /login form
node $C open /candidates               # paths only, on this worktree's origin
node $C snapshot                       # accessibility tree: roles and names for click and fill
node $C click link "Ana Seed"          # exact name first, then a unique substring
node $C fill "Search name, email…" ana # label or placeholder
node $C select Rows 25                 # a dropdown by label, option by visible text
node $C press Enter
node $C wait-settle
node $C console                        # errors and warnings since the previous console
node $C sql "select slug, status, starred from candidate_notes"   # one statement, read-only transaction (no table writes)
```

- `--` ends flags: `node $C fill -- "Report name" "--draft"`.
- Each command checks the page is on this worktree's exact origin before and after it acts, then waits until
  requests finish and the layout stops changing (`"settled": true`; when false, `pending` lists open requests).
- Every browser command returns `url`, `viewport` and `errors`, failed ones too. `errors` holds console errors, page
  errors, failed requests and HTTP 5xx since the previous command; they are collected for the browser's whole life,
  so nothing between commands is lost. Any entry is a finding. `console` returns everything since the previous
  `console` (or the browser start), plus warnings and HTTP 4xx, and `"clean"`.
- One headless Chrome per worktree stays open between commands (state, dialogs and sign-in persist).
- Never a real Google account, never Gmail OAuth, never coordinates.

## Evidence

`node $C screenshot [--width 375|768|1280] [--full] [--name <a-z0-9->] [--pr <n>]` waits for the layout to settle
and writes a PNG to `~/Projects/personal-projects/kame-ops/state/evidence/kame-pick-<pr or branch>/<HEAD>/<name>.png`
(`<HEAD>` is read at capture time). The default name is `<path>-<width>`. It refuses any path outside that folder or
inside the worktree; media is never committed. The width stays for later commands. Pass `--pr <n>` once the PR
exists so `st-agent evidence upload <pr url>` finds the files.

Proof standards:

- Drive the real user path (links, buttons, forms), not test-only endpoints or internal setters.
- Capture the action and the resulting state with `errors` empty, and check the side effect with `sql` (the row
  written), not just a message on screen.
- Seed data and the seeded account only. When the seed lacks what a journey needs, the journey fails and the reason
  goes in that feature's Gotchas. Never weaken a journey to make it pass.

## Cleanup

`node $C down` stops the browser and the Vite process this worktree's `up` started, only after checking the
recorded PID, start time and folder (or Chrome profile) still match; a process that no longer matches is left
alone. It removes the state file and the browser profile and keeps the evidence. It leaves the local Supabase
running because every kame-pick worktree shares it: stop it with `supabase stop --workdir <worktree>` when no other
worktree needs it. Run `down` after every failed attempt too.

## Gotchas

- **One local database for every worktree.** All kame-pick worktrees share the local Supabase stack (project
  `kame-pick`, ports 54430 to 54439). Stars, notes, statuses and reports written by one run stay for the next, and
  the schema carries the migrations of every branch that ran `up`. Once a branch applies a migration, `up` in a
  worktree without it fails ("the shared local database has a migration this branch does not have"): rebase on
  `origin/main` if that branch merged, else run `supabase db reset --local --workdir <worktree>` (wipes local data
  for every kame-pick worktree), then `up`. Assert on the change you make, undo your writes through the UI, and when
  a branch adds a migration say so in the PR.
- `up` never adopts a server it did not start: an Orca **UI** tab (`bun run ui`) or any other listener on a port is
  skipped, and the served `VITE_SUPABASE_URL` is checked on the server `up` started. An empty or non-loopback URL is
  refused.
- `supabase start` needs Docker Desktop running. On a loaded machine Postgres can take minutes to initialize; `up`
  waits up to 5 minutes for it to accept connections.
- Under `vite dev` the first visit to a page can pause while Vite bundles dependencies. If a command returns
  `"settled": false`, run `wait-settle` before reading the page.
- Screenshots go to `kame-pick-<branch>` until you pass `--pr <n>`; pass it once the PR exists.
