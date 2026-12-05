<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

## This package

The single Convex backend for both Bumerang apps: `apps/admin` (Administrator,
web) and the planned mobile app (Korisnik). There is one schema and one set of
functions; only this folder runs `npx convex dev` / `npx convex deploy`.

- Roles live in `users.role` (`"admin" | "user"`). Every admin query or mutation
  starts with `requireAdmin(ctx)` from `convex/lib/auth.ts`.
- Admin accounts are created only by `internal.seed.createAdmin`; there is no
  admin sign-up.
