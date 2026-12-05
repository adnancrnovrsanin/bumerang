# Bumerang

Monorepo (bun workspaces) for the faculty equipment rental system. Requirements
and wireframes are in `docs/`.

- `packages/backend` (`@bumerang/backend`): the one Convex backend: schema,
  functions, auth. It is the only place that runs `npx convex dev` or
  `npx convex deploy`; every push replaces all functions and the schema on the
  deployment, so a second `convex/` folder anywhere would overwrite it. Read its
  `CLAUDE.md` and `convex/_generated/ai/guidelines.md` before Convex work.
- `apps/admin` (`@bumerang/admin`): Next.js web app for the Administrator role.
  Read its `AGENTS.md` before Next.js work.
- `apps/mobile` (planned): Expo app for the Korisnik role, a client of the same
  backend.

Clients import the API from `@bumerang/backend/convex/_generated/api`. Use bun
from the repo root: `bun install`, `bun run dev:backend`, `bun run dev:admin`.
