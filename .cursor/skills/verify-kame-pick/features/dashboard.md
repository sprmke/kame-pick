# Dashboard

`/` summarizes the workspace: applicant counts, the pipeline by status, quick links and saved report counts.

## Sub-features

- Cards: Total applicants, With GitHub, With resume PDF, Starred
- Pipeline status (count per status), Quick actions (Run ranking analysis, Sync Gmail applicants, Browse all
  candidates), "<n> saved reports · <n> analysis runs"

## How to get to it (user POV)

Sign in, or click **Dashboard** in the sidebar.

## Driving it with control.mjs

Preconditions: signed in.

| Action        | Command                                       | Proof                                                                     |
| ------------- | --------------------------------------------- | ------------------------------------------------------------------------- |
| Open          | `node $C open /`                              | `"title": "Kame Pick"`, `errors` empty                                    |
| Read          | `node $C snapshot`                            | `heading "Dashboard"`, "AI-Assisted Web Developer · 3 synced candidates", `term: shortlisted` |
| Quick action  | `node $C click link "Browse all candidates"`  | `"url"` ends `/candidates`                                                |
| Capture       | `node $C screenshot --width 1280`, then `--width 375` | two PNGs                                                          |

## Gotchas

- Counts reflect the shared local database: a star, status or report written by another run changes them. Compare
  before and after your own action.
- The layout does not adapt below 768: at 375 the fixed sidebar takes most of the screen (#13).
- The round TanStack Devtools button (bottom right) shows in dev screenshots; it is not part of the app.
