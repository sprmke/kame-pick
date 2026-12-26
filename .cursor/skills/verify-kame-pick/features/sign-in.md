# Sign in and sign out

Email and password sign-in on `/login` against local Supabase Auth. A protected page redirects a signed-out visitor
to `/login?next=<path>`, and signing in returns them there. `/` redirects to `/login` with no `next`; `/signup` and
the auth callbacks are public.

## Sub-features

- Sign-in form (Email, Password, Sign in), error message on bad credentials, link to `/signup`
- Redirect to `/login?next=<path>` from a protected page when signed out (plain `/login` from `/`); back to `next`
  (or `/`) after sign-in
- Sign out button at the bottom of the sidebar, showing the signed-in email above it

## How to get to it (user POV)

Open a protected page such as `/candidates` while signed out, or click **Sign out** in the sidebar.

## Driving it with control.mjs

Preconditions: `doctor` ok, then `node $C login` (doctor checks the credentials, not the browser session).

| Action           | Command                         | Proof                                                       |
| ---------------- | ------------------------------- | ----------------------------------------------------------- |
| Sign out         | `node $C click button "Sign out"` | `"url"` ends `/login`                                     |
| Guarded page     | `node $C open /reports`         | `"url"` is `/login?next=%2Freports`                         |
| Sign in          | `node $C login`                 | `"url"` ends `/reports`, `"user": "verify@kame-pick.test"`  |
| Who is signed in | `node $C snapshot`              | `paragraph: verify@kame-pick.test` above `button "Sign out"` |

## Gotchas

- `login` stays on a `/login?next=` page if one is open, so the redirect back is part of the proof; from any other
  page it opens `/login` and lands on `/`.
- `down` deletes the browser profile and its session; `up` signs in again.
- Sign-up creates a real local user and workspace in the shared database; use the seeded account instead.
