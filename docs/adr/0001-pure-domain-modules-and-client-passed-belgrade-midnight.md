# Pure domain modules and client-passed Belgrade midnight

Status: accepted

All Bumerang domain rules (`time`, `pricing`, `occupancy`, `reference`, `validation`, `equipmentMeta`, `errors`) live in `packages/backend/convex/lib/` with zero Convex imports so `@bumerang/backend`, `@bumerang/admin`, and `@bumerang/mobile` share one source of truth. `time.ts` implements the deterministic EU DST rule for `Europe/Belgrade` directly instead of relying on `Intl.DateTimeFormat` so calendar math behaves identically across Convex V8, Node, and React Native runtimes.

Convex queries never call `Date.now()`; clients compute `todayStartMs` (Belgrade midnight UTC ms) via `lib/time.ts` and pass it as a query argument.

## Considered options

- **Call `Date.now()` inside Convex queries:** Rejected because Convex caches reactive query results by arguments and read set; reading wall-clock time breaks query determinism and never re-evaluates automatically at Belgrade midnight.
- **Duplicate validation and formatting per app:** Rejected because Serbian validation messages, pricing rounding, and inspection overdue rules must stay identical across web admin, mobile, and backend.

## Consequences

- Every time-sensitive query (`equipment.list`, `equipment.getDetail`, `dashboard.counters`) requires `todayStartMs: number` in its `args`, and clients roll it over at Belgrade midnight (`apps/admin/lib/today.ts`).
- Pure modules under `packages/backend/convex/lib/` must stay ES2017-compatible (for example, `BigInt(...)` instead of `98n` literals) so `@bumerang/admin` typechecks them without changing its compiler target.
