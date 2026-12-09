# One-minute cron time engine and derived expiry outcome

Status: accepted

Time-driven rental transitions and notifications run from a single one-minute Convex cron that calls `runTick(ctx, now)` in `packages/backend/convex/timeEngine.ts`. Each step reads an index range, re-checks the row's current state and its idempotency stamp (for example `pickupNotifiedAt`), and acts at most once. Mutations that change who holds an item (`reservations.create`, `cancel`, `swapEquipment`, and later return, close and status change) call the same `reevaluateEquipment(ctx, equipmentId, now)` inline, so their effects do not wait for the next tick.

When a reservation reaches its reserved end without pickup, the choice between Isteklo and Otkazano with reason `not_returned` (pretp. 10 and 11) is derived at that moment from the predecessor's holding interval `[actualStart, actualEnd ?? now)` by the pure `expiryOutcome` in `lib/rentalTimeline.ts`. No `slotBlockedByPredecessor` flag is stored.

## Considered options

- **`ctx.scheduler.runAt` per reservation (window open, reserved end, reminders):** Rejected because every mutation that changes timing (cancel, swap, extension, early return, admin close, equipment status change) would have to store, cancel and reschedule job ids; one forgotten place sends a stale or wrong notification.
- **Lazy derivation in queries (no jobs):** Rejected because notifications, and later push, must be produced without a client reading anything, and folding a virtual state into every query conflicts with ADR 0001.
- **A stored `slotBlockedByPredecessor` flag set by the tick:** Rejected because it depends on the tick observing the overrun while it happens, and it duplicates facts already recorded in `actualStart` and `actualEnd`.

## Consequences

- Notifications can arrive up to one minute late when no mutation triggers `reevaluateEquipment`.
- convex-test does not run crons, so tests call `runTick` with a fake `now`; the cron wrapper itself stays trivial.
- Every new time-driven feature (S5 end reminder, S6 overdue, S8 payment reminder) adds a step to `runTick` with its own index range and stamp, never a scheduled job.
- Step 4 stamps `overdueSince = reservedEnd` and sends the first `overdue` notice at any time of day. Step 5 runs Monday to Friday 08:00–20:00. It sends one `overdue` reminder per 30-minute step counted from `reservedEnd`, without catching up missed steps, and calls `reevaluateEquipment` for every overdue unit, so reservations entering the endangered horizon are warned.
- `reevaluateEquipment` decides every per-unit notice through the pure `equipmentNoticesDue`: `pickup_available`, `predecessor_late` and `predecessor_returned`, with its merged "Preuzimanje je moguće." variant. `completeReturn` and `adminRentalClose.close` reach it through `finalizeRental`.
