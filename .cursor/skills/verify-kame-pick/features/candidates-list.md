# Candidates list

`/candidates` lists applicants with score, tier, GitHub, status and received date; search, sort, filters and
pagination live in the URL.

## Sub-features

- Search box (debounced, also on Enter) -> `?q=`
- Sort dropdown and sortable column headers -> `?sort=&order=`; status dropdown -> `?status=`; **★ Starred** toggle
  -> `?starred=`
- Rows per page (10, 15, 25, 50) -> `?per_page=`, Previous and Next
- Each row links to the candidate detail page

## How to get to it (user POV)

Sidebar **Candidates**, or **Browse all candidates** on the dashboard.

## Driving it with control.mjs

Preconditions: signed in.

| Action         | Command                                        | Proof                                                              |
| -------------- | ---------------------------------------------- | ------------------------------------------------------------------ |
| Open           | `node $C open /candidates`                     | snapshot rows: "Ana Seed ... 64/100", "Ben Seed ... 53/100", "Carla Seed ... 28/100", "Showing 1–3 of 3" |
| Search         | `node $C fill "Search name, email…" ben`       | `"url"` has `q=ben`; snapshot has only the Ben Seed row            |
| Sort by name   | `node $C click button "Name"`                  | `"url"` has `sort=name&order=asc`                                  |
| Status filter  | `node $C open "/candidates?status=shortlisted"` | snapshot: only Ana Seed, "Showing 1–1 of 1"                      |
| Starred only   | `node $C click button "★ Starred"`             | `"url"` has `starred=%221%22`                                      |
| Rows per page  | `node $C select Rows 10`                       | `"url"` has `per_page=10`                                          |
| Capture        | `node $C screenshot --width 1280`, then `--width 375` | `candidates-1280.png`, `candidates-375.png`                  |

## Gotchas

- The sort and status dropdowns have no accessible name, so `select` cannot target them (#14): use the column
  header buttons or open the URL with `?sort=` / `?status=`.
- The Starred toggle and `select Rows 10` write quoted strings into the URL (`starred=%221%22`, `page=%221%22`); the
  list still filters and shows page 1.
- Search is in the URL: `fill "Search name, email…" ""` clears it.
