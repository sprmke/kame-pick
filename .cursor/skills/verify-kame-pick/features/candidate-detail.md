# Candidate detail

`/candidates/$slug` shows one applicant: score badges, score breakdown, pipeline status, star, recruiter notes,
links, resume and the email conversation with a shortlist email composer.

## Sub-features

- Header: name, email, subject, score and tier badges
- Score breakdown (experience, tech stack, required and preferred skills, Git, AI tools, location)
- Pipeline status dropdown, **☆ Star candidate** / **★ Starred — click to unstar**, Recruiter notes with **Save notes**
- Links & portfolio, Resume, Email conversation (Preview; Send needs Gmail)

## How to get to it (user POV)

Click a row on `/candidates`, or **Full profile** on a report.

## Driving it with control.mjs

Preconditions: signed in, `open /candidates`.

| Action      | Command                                                                  | Proof                                                          |
| ----------- | ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Open        | `node $C click link "Ben Seed"`                                          | `"url"` ends `/candidates/ben-seed`; `heading "Ben Seed"`, "53/100" |
| Star        | `node $C click button "Star candidate"`                                  | snapshot `button "★ Starred — click to unstar"`               |
| Write notes | `node $C fill "Interview notes, concerns, next steps…" "Verify note"`    | `errors` empty                                                 |
| Save notes  | `node $C click button "Save notes"`                                      | snapshot `paragraph: Saved`                                    |
| Side effect | `node $C sql "select starred, notes from candidate_notes join organization_members using (organization_id) where slug = 'ben-seed' and user_id = 'a11ce000-0000-4000-8000-000000000001'"` | `starred: true`, `notes: "Verify note"`              |
| Undo        | `click button "click to unstar"`, `fill "Interview notes, concerns, next steps…" ""`, `click button "Save notes"` | `sql` shows `starred: false`, `notes: ""` |

## Gotchas

- Every worktree shares this seeded candidate. Write a note unique to your run (for example your branch name) and
  check that exact value; two runs editing the same candidate at once overwrite each other.
- The Status dropdown has no accessible name (its label is not linked), so `control.mjs` cannot change status (#14).
- A missing slug (`open /candidates/no-such-candidate`) answers 500 with "Candidate not found" in `errors`; that is
  the app's current behavior, not a harness fault.
- Email send is disabled without Gmail ("Gmail send is not ready"); never connect a real account.
