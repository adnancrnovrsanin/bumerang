# Pure domain modules and client-passed Belgrade midnight

Status: accepted

All Bumerang domain rules (`time`, `pricing`, `occupancy`, `reference`, `validation`, `equipmentMeta`, `errors`, `availability`, `reservationRules`, `rentalTimeline`, `notificationMessages`, `rentalLifecycle`, `equipmentLifecycle`) live in `packages/backend/convex/lib/` with zero Convex imports so `@bumerang/backend`, `@bumerang/admin`, and `@bumerang/mobile` share one source of truth. `time.ts` implements the deterministic EU DST rule for `Europe/Belgrade` directly instead of relying on `Intl.DateTimeFormat` so calendar math behaves identically across Convex V8, Node, and React Native runtimes.

Convex queries never call `Date.now()`; clients compute `todayStartMs` (Belgrade midnight UTC ms) and, when hourly granularity is needed, `currentHourStartMs` (Belgrade start of the current hour via `belgradeHourStart`) from `lib/time.ts` and pass them as query arguments.

## Considered options

- **Call `Date.now()` inside Convex queries:** Rejected because Convex caches reactive query results by arguments and read set; reading wall-clock time breaks query determinism and never re-evaluates automatically at Belgrade midnight.
- **Duplicate validation and formatting per app:** Rejected because Serbian validation messages, pricing rounding, and inspection overdue rules must stay identical across web admin, mobile, and backend.

## Consequences

- Every time-sensitive query (`equipment.list`, `equipment.getDetail`, `dashboard.counters`, `inspections.listQueue`, `inspections.getPreview`) requires `todayStartMs: number` in its `args`, and clients roll it over at Belgrade midnight (`apps/admin/lib/today.ts`).
- Queries that evaluate passed hours, overdue active rentals, or Belgrade availability slots (`catalog.list`, `catalog.getDetail`, `reservations.*`) also require `currentHourStartMs: number` computed via `belgradeHourStart` in `lib/time.ts`, keeping query caching deterministic while rolling over cleanly on each Belgrade hour boundary.
- Pure modules under `packages/backend/convex/lib/` must stay ES2017-compatible (for example, `BigInt(...)` instead of `98n` literals) so `@bumerang/admin` typechecks them without changing its compiler target.
- Queries stay time-free, so the mobile app reads server time through the user mutation `clock.now` (which writes nothing), keeps an offset, and computes duration, `Trenutni iznos`, and prekoračenje locally.
- `lib/equipmentStatus.ts` (`changeEquipmentStatus`, `loadCancellationPreview`, accepting optional `inspectionId`/`problemReportId` references) is a Convex helper next to `finalizeRental`, not a pure module.
