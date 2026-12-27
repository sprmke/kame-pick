# Kame Pick feature map

`C=.cursor/skills/verify-kame-pick/control.mjs`. Baseline: `node $C up` (signs in), `node $C doctor` ok. If a
command lands on `/login`, run `node $C login`.

Seed (`supabase/seed.sql`): recruiter `verify@kame-pick.test` in "Verify Workspace"; three fictional applicants with
no GitHub links and no resume files: **Ana Seed** (64/100, Tier B, shortlisted, starred), **Ben Seed** (53/100, Tier
A, new) and **Carla Seed** (28/100, Tier A, new). Job criteria: the default `config/job-criteria.yaml` (role
"AI-Assisted Web Developer").

Conventions: find names with `snapshot`; check every write with `sql`; prove a UI change at 1280 and 375 (the width
stays set until the next `--width`). The local database is shared by every kame-pick worktree and keeps what earlier
runs wrote, so assert on changes you make, not on absolute counts, and undo your writes through the UI.

| Feature                | Route               | File                                       |
| ---------------------- | ------------------- | ------------------------------------------ |
| Sign in and sign out   | `/login`            | [sign-in.md](sign-in.md)                   |
| Dashboard              | `/`                 | [dashboard.md](dashboard.md)               |
| Candidates list        | `/candidates`       | [candidates-list.md](candidates-list.md)   |
| Candidate detail       | `/candidates/$slug` | [candidate-detail.md](candidate-detail.md) |
| Rank, analyze, reports | `/analyze`, `/reports` | [rank-and-analyze.md](rank-and-analyze.md) |

Not mapped: Gmail sync (`/sync`), Gmail connect and sending email (Settings, candidate email panel) need Google
OAuth, which the skill never uses; editing job criteria in Settings; resume PDFs (the seed has no files).
