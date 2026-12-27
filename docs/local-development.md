# Local development

## Prerequisites

- [Bun](https://bun.sh/) (or Node.js 20+)
- Supabase project with migrations applied
- `.env.local` from `.env.example`

## Run

```bash
bun install
bun run dev
```

Open http://localhost:3000 → sign up → dashboard.

## Environment

Copy `.env.example` → `.env.local`. Required:

| Variable                                       | Notes                                 |
| ---------------------------------------------- | ------------------------------------- |
| `SUPABASE_URL` / `VITE_SUPABASE_URL`           | Same project URL                      |
| `SUPABASE_ANON_KEY` / `VITE_SUPABASE_ANON_KEY` | Same anon key                         |
| `SUPABASE_SERVICE_ROLE_KEY`                    | Server only                           |
| `DATABASE_URL`                                 | Supabase **pooler** URI (recommended) |

Apply migrations:

```bash
supabase link --project-ref <ref>
supabase db push
```

## Gmail sync

1. Connect Gmail in **Settings**
2. Run sync from **Sync** page (`/sync`)

Requires `GOOGLE_OAUTH_*` and `TOKEN_ENCRYPTION_KEY` in `.env.local`.

## Import legacy `./data/` (optional)

After signup:

```bash
bun run migrate:local
```

Auto-picks your org if `ORGANIZATION_ID` is unset and only one org exists.

## Orca worktrees

Each Orca worktree gets its own sticky Vite port:

| Checkout             | Port                 |
| -------------------- | -------------------- |
| Primary checkout     | `3000`               |
| Other Orca worktrees | Sticky `3300`-`3399` |

```bash
bun run ui          # this worktree's Vite, writes .local/vite-port
bun run ui:port     # print the port only
```

`orca.yaml` runs `bun install` and copies `.env.local` from the primary
checkout on setup, opens a **UI** tab, and stops only this worktree's Vite on
archive.

Sign-in uses the app's existing email/password form. Create an account on the
Supabase project configured in `.env.local` if you need one. Password sign-in
works on any local port. OAuth and
email callbacks are still registered for `http://localhost:3000` only.

## Local Supabase and seed data

`supabase start` runs a local stack on ports 54430-54439 (`supabase/config.toml`)
and applies `supabase/migrations/`. Every kame-pick worktree shares this one local
stack. Skill `verify-kame-pick` starts it, applies `supabase/seed.sql` (recruiter
`verify@kame-pick.test`, password in the seed file, and three fictional
applicants) and runs this worktree's app against it without touching `.env.local`.
The seed's password is public, so the Supabase CLI's own seeding is off
(`[db.seed] enabled = false`) and the seed must never run against a hosted project.

## Supabase Auth redirects

Authentication → URL Configuration:

- `http://localhost:3000/auth/callback`
