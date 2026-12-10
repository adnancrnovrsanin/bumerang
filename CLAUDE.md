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
- `apps/mobile` (`@bumerang/mobile`): Expo app for the Korisnik role, a client of the same
  backend.

Clients import the API from `@bumerang/backend/convex/_generated/api` and pure domain helpers from `@bumerang/backend/convex/lib/`. Use bun from the repo root: `bun install`, `bun run dev:backend`, `bun run dev:admin`, `bun run dev:mobile`.

## Documentation

- Domain vocabulary and forbidden synonyms: read `CONTEXT.md` before writing UI copy, errors, or schema names.
- Architectural trade-offs (pure domain seam, Belgrade midnight & server clock, custom password change, offline mutation gate, one-minute cron time engine and derived expiry outcome): read `docs/adr/` before altering query time args, auth password flows, client mutation wrappers, or the time engine (cron tick, `reevaluateEquipment` callers).
- Implemented slice specs as built: `docs/specs/` (S0+S1: `docs/specs/2026-12-06-web-admin-s0-s1.md`, S2: `docs/specs/2026-12-07-mobile-shell-profile-catalog-s2.md`, S3 mobile: `docs/specs/2026-12-07-mobile-reservations-s3.md`, S3 web admin: `docs/specs/2026-12-08-web-admin-rentals-calendar-s3.md`, S4 time engine and notifications: `docs/specs/2026-12-08-time-engine-notifications-s4.md`, S5 pickup, active rental, and return: `docs/specs/2026-12-09-pickup-active-return-s5.md`, S6 overdue, endangered reservations, and admin close: `docs/specs/2026-12-09-overdue-predecessor-close-s6.md`, S7 equipment lifecycle, inspections, and problem reports: `docs/specs/2026-12-10-equipment-lifecycle-problem-reports-s7.md`).
- Full slice roadmap and requirements audit (S4-S9 planning reference): `docs/notes/2026-12-05-requirements-audit.md`.
- Expo Go camera, QR, photo compression, and S9 dev-build notes: `docs/notes/2026-12-09-camera-qr-spike.md`.
