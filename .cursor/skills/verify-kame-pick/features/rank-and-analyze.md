# Rank, analyze and saved reports

`/analyze` filters the applicant pool, previews how many match, then **Run & open report** ranks them, saves the run
and opens `/reports/$id`. `/reports` (sidebar **Rankings**) lists saved runs.

## Sub-features

- 1. Job criteria (collapsible YAML editor), 2. Filters & ranking: Reset, Preview pool, Synced / Match filters /
  Top N cards, Report name, Top N, Minimum score, Experience level, years, tiers, tech stack, AI tools, honors,
  GitHub, location chips
- Run & open report -> `/reports/$id`: ranked list, selected candidate summary, Full profile and Email thread links,
  Ranking settings, Email candidates
- `/reports`: saved runs, New analysis

## How to get to it (user POV)

Sidebar **Rank & Analyze** (or **Run ranking analysis** on the dashboard); sidebar **Rankings** for saved runs.

## Driving it with control.mjs

Preconditions: signed in.

| Action       | Command                                                  | Proof                                                                  |
| ------------ | -------------------------------------------------------- | ---------------------------------------------------------------------- |
| Open         | `node $C open /analyze`                                  | snapshot: Synced "3", Match filters "2", "Will rank top 2 of 2"        |
| Name it      | `node $C fill "Report name" "verify-seed-run"`           | `errors` empty                                                         |
| Run          | `node $C click button "Run & open report"`               | `"url"` ends `/reports/<id>`; `heading "verify-seed-run"`, "2 candidates", #1 Ana Seed, #2 Ben Seed |
| Side effect  | `node $C sql "select name, jsonb_array_length(results_json) as ranked from analysis_runs where id = <id>"` (the `<id>` from `/reports/<id>`) | `name: "verify-seed-run"`, `ranked: 2` |
| Saved runs   | `node $C open /reports`                                  | snapshot has `link` "verify-seed-run"                                  |
| Filter       | `node $C open /analyze`, `node $C select Level "Fresh grad / no paid dev"`, then `click button "Preview pool"` | snapshot shows the option `[selected]` and new Match filters count |

## Gotchas

- The default filters (Filipino verified, max 2 years) drop Carla Seed, so 2 of 3 match.
- `click button "Run & open report"` can return `"settled": false` while the report page loads; run
  `node $C wait-settle` before reading it.
- Each run adds a row to `analysis_runs` in the shared database; use a unique report name and find your run by name.
