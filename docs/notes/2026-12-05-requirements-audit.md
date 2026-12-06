> Historical audit captured at `cf480fc` before S0/S1 implementation. S0 (shared backend core) and S1 (web admin accounts & equipment W3-W8) are now implemented and documented as built in `docs/specs/2026-12-06-web-admin-s0-s1.md`. Use this note as the roadmap reference for slices S2-S9.

# Requirements audit, 2026-12-05

Source: docs/Zadatak1_analiza_zahteva.md, docs/Bumerang — wireframes, code at cf480fc.

## Build plan

# Bumerang build plan

I checked this against the spec (docs/Zadatak1_analiza_zahteva.md, sections 4–6), `packages/backend/convex/schema.ts`, `lib/auth.ts` and the package manifests. I changed no files.

**Where things stand.** Every domain table is already in the schema. No domain function, cron, upload, Stripe, PDF or camera code exists yet. M1, M3 and W2 are done. M2 and W1 are partial: the sign-in logic works, but the landing pages are placeholders. M5 and W4 have only a library `changePassword` that enforces 10 characters, which breaks pretp. 41. Everything else is missing.

---

## 1. The shared domain core, and what must exist before any feature

All of it lives in `packages/backend/convex/lib/`. Modules marked **pure** have no Convex imports, the same way `validation.ts` works today, so the admin app and the mobile app can import them as well.

### C0. Schema changes (do them now, while there is no data)

**users**
- Make `firstName`, `lastName`, `email` and `phone` required.
- Add `username`. It never changes (pretp. 39), so copying it here never goes stale.
- Add `searchText` with a search index. W11 needs it for its "filter po korisniku", and W13 and W14 need it to show the user. Today the username lives only in the authUsername component.

**rentals**
- Add `number`, the sequence number behind "1043/2026" and the poziv na broj.
- Add these stamps so jobs run once and stay idempotent: `pickupNotifiedAt`, `lateWarnedAt`, `predecessorReturnedNotifiedAt`, `endReminderSentAt`, `overdueSince`, `lastOverdueReminderAt`, `paymentReminderSentAt`.
- Add `slotBlockedByPredecessor`, a boolean. At the end of the slot it decides between Isteklo and Otkazano/not_returned (pretp. 10 and 11).
- Add these indexes:
  - `by_equipment_and_state`: is the item free now, the predecessor lookup, and the cascade cancel in W9, W10, W14 and W15.
  - `by_state_and_reservedStart`: when the pickup window opens.
  - `by_state_and_overdueSince`: a reactive overdue counter.

**Other tables**
- A new `counters` table `{ name, value }`. Convex has no auto-increment.
- `equipmentStatusChanges`: add an optional `rentalId`, for status changes made by closing a rental (pretp. 37).
- `pushTokens`: add `platform` and `updatedAt`.

### C1. `lib/time.ts` (pure, unit-tested, written first)

Store every instant as UTC ms. Evaluate every wall-clock rule in Europe/Belgrade, either by hard-coding the EU DST rule (last Sunday of March and of October, 01:00 UTC) or with Intl. Test which one works in the Convex runtime.

Functions:
- `belgradeParts(ms)`
- `slotToMs(date, hour)`
- `isWorkingDay`
- `isWorkingHours(ms)`, which uses the half-open interval [08:00, 20:00)
- `pickupWindowStart(reservedStart) = max(start − 1 h, 08:00 of the same day)` (pretp. 8)
- `dayStart(ms)` and `addCalendarDays`
- `isWithinHorizon(date)`: date ≤ today + 30 (pretp. 2)
- `isTodayOrNextWorkingDay` (pretp. 43)
- `nextReturnPossibleAt` (6/Vraćanje)

It backs pretp. 1, 2, 8, 21, 22 and 27, ogr. 12 (Datum uplate), and the inspection due dates.

### C2. `lib/pricing.ts` (pure)

```ts
startedMinutes(a, b) = Math.ceil((b - a) / 60000)
amount = Math.floor((price * minutes + 30) / 60)   // integer math, half-up
```

This follows pretp. 18. The duration label ("3 h 10 min") is built from the same minutes. An amount of 0 makes the rental Plaćeno with method `none` (pretp. 23). The mobile app uses the same function for the live amount in M11, and the admin app uses it for W11 and W12.

To keep the live amount on server time (pretp. 22), a query returns `serverNow`. The client stores the offset between that and its own clock and adds it to `Date.now()`.

### C3. `lib/occupancy.ts`

One function gives the interval a rental occupies:

| State | Occupied interval |
|---|---|
| reserved, active | [reservedStart, reservedEnd) |
| completed, closed | [reservedStart, min(actualEnd, reservedEnd)) |
| cancelled, expired | none |

Completed and closed stop at the actual end because an early return frees the rest of the slot (pretp. 15). Being overdue only adds warnings. It does not block later slots, since 6/Rezervacija only warns about it.

`findConflicts(ctx, equipmentId, start, end, excludeId)` reads `by_equipment_and_reservedStart` from `dayStart(start)` up to `end`. A slot never crosses a day, so the overlapping rows must start on the same day. Doing this read inside the mutation makes Convex OCC serialise two people booking at once (ogr. 2).

The same helpers serve:
- The 6/Katalog term filter and the 6/Detalji calendar, where slots in the past or already started count as busy.
- Extension (pretp. 16), which also reports the last free hour ("do kog sata").
- Swap candidates (pretp. 7).
- `isFreeNow(equipmentId, now)` for pretp. 10: no active rental, and no other reservation whose slot is running.

### C4. `lib/rentalState.ts`

Transitions follow ogr. 9:

- reserved → active, cancelled or expired
- active → completed or closed

`assertTransition` throws a typed error. Derived values:
- `isOverdue`: state is active and `now >= reservedEnd`, or a stored `overdueSince` exists.
- `predecessorOf(reservation)`: the latest active or completed rental of the same item before this one.
- `isPredecessorLate`: that predecessor is active and overdue.
- `endangeredBy(overdueRental)`: rentals with state reserved on the same item with `reservedStart >= overdueRental.reservedEnd`. This is the "ugrožava N" in W11. The exact range is a decision (section 4).

### C5. Shared mutations (helpers called inside mutations)

- **`setEquipmentStatus(ctx, { equipmentId, to, reason, adminId, reportId?, inspectionId?, rentalId? })`**
  - Writes the history row (pretp. 32).
  - When the item leaves Dostupna, cancels every reservation still in state reserved, including those whose slot already started, with reason `equipment_withdrawn`, and notifies those users (pretp. 30).
  - When the item returns to Dostupna, writes an inspection with outcome `ok` and moves the due date (pretp. 34).
  - Has a companion `previewCancellations` query that counts what would be cancelled.
  - W9, W10, W14 and W15 all use it. Build it once.
- **`finalizeRental(ctx, rental, endAt, { photos? | closeNote, closedBy })`**
  - Sets `actualEnd` and the amount (C2), the state completed or closed, and `paymentStatus` unpaid, or paid with method `none` when the amount is 0.
  - Sends the completion or closure notification.
  - Calls `reevaluateEquipment` and notifies users whose reservations were endangered that the item is back ("oprema vraćena").
  - M12 and W15 use it.
- **`reevaluateEquipment(ctx, equipmentId, now)`**
  - Runs after return, close, cancel, swap, expiry, status change and reservation create.
  - Sends `pickup_available`, `predecessor_late` or `predecessor_returned` to the next reservations, guarded by the stamps from C0.
  - It is the single place that implements the timing rules of pretp. 43.
- **`notify(ctx, userId, type, rentalId, params)`**
  - Inserts into `notifications` using Serbian templates from `lib/messages.ts`.
  - Calls `ctx.scheduler.runAfter(0, internal.push.send, { id })`. That target is a no-op until slice S9.
- **`nextReferenceNumber(ctx)`**
  - Reads and increments the `counters` row.
  - Builds the model 97 poziv na broj with ISO 7064 MOD 97-10 control digits.
  - Assigned when the reservation is created, so it is stable for the predračun (pretp. 25) and for Stripe.
- **`requireUser(ctx)`**, the mobile counterpart of `requireAdmin`.
- **Error convention.** Every mutation throws `ConvexError({ code, message })` with the Serbian text written on the server, so both apps show the same strings. Settle the pronoun first: the wireframes address the user informally ("ti"), while the current mobile and backend text is formal.

### C6. One job runner, `convex/crons.ts`

A one-minute interval calls `internal.jobs.tick`, which calls `runTick(ctx, now)`. Taking `now` as an argument is what makes it testable: convex-test does not run crons, so tests call `runTick` with a fake `now`.

Each step reads an index range, handles at most about 100 rows, and checks the row's state and stamp again before acting:

1. **Expire.** `state = reserved` and `reservedEnd <= now` → Isteklo, or Otkazano/not_returned (pretp. 10 and 11).
2. **Window opens.** `state = reserved`, `reservedStart <= now + 1 h`, window already open, no `pickupNotifiedAt` → `reevaluateEquipment`.
3. **End reminder.** Active, `reservedEnd − 1 h <= now`, no `endReminderSentAt` → reminder. Skip it when pickup happened inside that last hour.
4. **Overdue start.** Active, `reservedEnd <= now`, no `overdueSince` → stamp, notify, warn endangered reservations.
5. **Overdue reminders.** Every 30 minutes, only during working hours (pretp. 21).

Daily jobs (`crons.daily`, in UTC that maps to Belgrade time):
- Day-5 unpaid reminder (pretp. 27).
- The day-7 block. It needs no job if the reservation check computes it from `actualEnd` with a calendar-day rule.
- Cleanup of orphaned uploads.

I prefer this over `scheduler.runAt` per item because extension, swap, early return and closure then never have to cancel or move jobs.

The stamps also fix stale reactivity (`Date.now()` in a query is cached). The overdue counter reads the `overdueSince` stamp. The inspection counter (pretp. 36 asks for it only on login and on opening a page) takes a coarse `asOf` argument from the client.

### C7. Uploads, `convex/files.ts`

- `generateUploadUrl`, gated by role.
- `validateUpload(ctx, storageId, { maxBytes: 5 MB, types: jpeg/png })`, which reads `ctx.db.system.get("_storage", id)` (ogr. 12).
- The storage id is attached in the same mutation that completes the action, so nothing is half recorded (pretp. 47).

### C8. Seed (pretp. 46)

`seed.ts` becomes an idempotent internal action that:
- Stores sample photos with `ctx.storage.store`.
- Inserts:
  - the admin, plus two or three users with valid usernames ("marko_p", not "marko.p", per ogr. 12);
  - the pickup point with a fixed `bumerang:place:<code>`;
  - about 12 items covering all six types, including two of the same type so swap can be shown.
- Later slices add sample rentals in every state, reports and inspections, with times relative to now.

Also add an `internal.dev.shiftRental` tool, run with `npx convex run`, that moves a rental's times relative to now. Without it you cannot demo or test overdue, the pickup window or expiry without waiting hours.

### Needed before the first feature

C0, C1, C2, C3 (the pure parts), the C5 error convention, `requireUser`, `nextReferenceNumber`, C8 v1 (users, equipment, pickup point) and both app shells:
- **admin**: a sidebar with Oprema, Kontrola opreme, Prijave problema, Iznajmljivanja and Kalendar rezervacija;
- **mobile**: tabs Katalog, Rezervacije, Aktivno, Obaveštenja and Profil, replacing the Expo template screens.

The rest is built with the first slice that needs it:
- `reevaluateEquipment`, `notify` and `tick` with S4;
- `finalizeRental` with S5;
- `setEquipmentStatus` with S7, although S6 already uses part of it in W15;
- uploads (C7) with S1.

---

## 2. Feature dependencies

"←" means "needs". C-numbers refer to section 1.

### Accounts

| Feature | Needs |
|---|---|
| M1 Registracija | done |
| M2 Prijava | done, except the landing screen, which needs M6 |
| M3 Odjava | done. Push-token removal is added with M15 push |
| M4 Izmena profila and W3 Izmena profila | one `users.updateProfile` mutation with a role-dependent email rule (pretp. 38) and a uniqueness check (pretp. 39) |
| M5 Promena lozinke and W4 Promena lozinke | one custom `users.changePassword` (8 characters, uses `verifyPassword` + `setAccountPassword`). Remove the library export, which enforces 10 |

### Equipment (admin)

| Feature | Needs |
|---|---|
| W7 Dodavanje | C7 uploads, a QR generator, C1 for the due date, and the first status-history row |
| W8 Izmena | W7. Recompute `inspectionDueAt` when the period changes |
| W5 Pregled opreme | the equipment table and the `search_name` index. W7 or the seed supplies data |
| W6 Detalj opreme | W5, W7 (reprint QR) and the history tables. It fills up as W9, W10 and W14 land |
| W9 Promena statusa | `setEquipmentStatus` (C5) and `notify` |
| W10 Redovna kontrola | W9's cascade, the `inspections` table and C1 due dates |

### Catalog and reservations (mobile)

| Feature | Needs |
|---|---|
| M6 Katalog | equipment exists (W7 or seed). The term filter needs C1 and C3 |
| M7 Detalji i kalendar | M6, C1 and C3. The "u prekoračenju kod drugog korisnika" notice needs `overdueSince` (S6) |
| M8 Rezervacija | M7, C1–C3, `nextReferenceNumber`. The lateness block needs overdue (S6). The unpaid block needs payments (S8) |
| M9 Moje rezervacije | M8. Cancel needs only M8. Swap needs predecessor logic and `reevaluateEquipment` (S6) |

### Rental lifecycle (mobile)

| Feature | Needs |
|---|---|
| M10 Preuzimanje | M9, `isFreeNow`, the item's QR payload (W7 or seed), camera and QR scanning, `notify` |
| M11 Aktivno i produženje | M10 and C2. Extension needs C3. The block for maintenance or exclusion needs W9. The block for lateness with other equipment needs S6 |
| M12 Vraćanje | M11, the pickup-point QR (seed), C7, camera, `finalizeRental` |
| M13 Plaćanje | M12 (or W15) produces unpaid rentals. Needs Stripe, PDF and IPS QR, `nextReferenceNumber` |
| M14 Istorija | M12, plus S4 expiry for Otkazano and Isteklo, W15 for Zatvoreno, M13 for paying from the detail |
| M15 Obaveštenja | `notify` plus `tick`. Its content grows with every slice. Push is separate |
| M16 Prijava problema | M11 or M12 rentals, or M9 reservations inside the pickup window. Needs C7, camera and gallery, `predecessorOf` |

### Rentals and reports (admin)

| Feature | Needs |
|---|---|
| W11 Pregled iznajmljivanja | rentals from M8 or the seed, C2 for the live amount, users `searchText`. The overdue and "ugrožava" columns need S6 |
| W12 Detalj iznajmljivanja | W11. Its variants need M12 photos, W15 note, M13 or W16 payment |
| W13 Kalendar | rentals and C1 |
| W14 Prijave problema | M16 (or seeded reports) and `setEquipmentStatus` |
| W15 Zatvaranje | W12, overdue (S6), `finalizeRental`, `setEquipmentStatus` |
| W16 Evidencija uplate | unpaid rentals (M12 or W15), the poziv na broj, `notify` |
| W1 counters | the inspection count right after W7; the overdue count after S6; new reports after M16 and W14 |

**The critical path:** W7 (or seed) → M6 → M7 → M8 → M10 → M11 → M12 → M13. Everything else hangs off one of these.

---

## 3. Recommended order: vertical slices

**What a slice is.** Each slice contains:
- the backend: functions plus convex-test tests;
- the screens in both apps that make it demoable;
- the slice's seed additions;
- one commit.

**The working loop with the AI assistant, per slice:**
1. Write a short brief that names the spec paragraphs (for example 6/Rezervacija, pretp. 1, 2, 5, 19, 27), the wireframe files, and the decisions from section 4.
2. Write the tests for the mutations first.
3. Build the UI.
4. Run `bun run typecheck` and the tests, then commit.

### S0. Foundation (about 2–3 days)

Build C0, C1, C2, the pure part of C3, the error convention, `requireUser`, `counters`, seed v1 and both navigation shells.

**Testable afterwards:**
- unit tests for DST weekends, 08:00 and 20:00 edges, the 30-day horizon, 190 min → 950 din, the 0 din case, and overlap edges;
- the seed loads, and both apps show empty navigation shells.

### S1. Accounts and equipment admin

**Features:** M4, M5, W3, W4 (the custom changePassword fixes the 8-versus-10 bug, which is live today), W7, W8, W5, W6 (data, status history, QR reprint), C7 uploads, the QR sticker generator, and W1 with the inspection counter only.

**Testable afterwards:**
- profile and password changes in both apps;
- the admin adds an item with a photo, sees it in the list with search and filters, edits it, prints its QR.

### S2. Catalog and details (mobile)

**Features:** M6 with name search, type chips and the term filter; M7 with the day strip and 12 slots; M2's landing switched to Katalog.

**Testable afterwards:** an item added in the admin appears on the phone without a refresh. This is a good early demo of the shared backend (pretp. 45).

### S3. Reservation

**Features:** M8, M9 (list and cancel, no swap yet), the read-only first version of W11, W13 (day view, then week view).

**Testable afterwards:**
- Tok 1 steps 1–4;
- convex-test cases for: two users booking the same slot (the second gets "Termin više nije slobodan"), the limit of 5, weekend, past start, more than 30 days ahead, and price lock (pretp. 19);
- the reservation appears in the admin list and calendar.

### S4. Time engine and notifications

**Features:** `tick`, `notify`, `reevaluateEquipment` (pickup_available only), expiry to Isteklo, M15 as the in-app list with unread markers and read-on-open, and M14 for Otkazano and Isteklo items.

**Testable afterwards:**
- `runTick(fakeNow)` tests;
- on a device, the dev tool moves a reservation so that the window opens now; the notification appears, and the reservation turns Isteklo at its end.

**Spike before S5: camera and QR, plus a development build.**

### S5. Pickup, active rental, return

**Features:** M10 (QR payload checks: wrong code, too early, item busy until X), M11 (live duration and amount with the server-time offset, extension), M12 (place QR, 1–3 camera photos, `finalizeRental`), the M16 report from an active rental (gallery allowed), the client connection gate (pretp. 47).

**Testable afterwards:** Tok 1 steps 5–12 end to end on a device. Return photos are visible in W12.

### S6. Overdue and predecessor

**Features:**
- overdue stamping and the 30-minute reminders;
- `predecessor_late` and `predecessor_returned`;
- M9 swap;
- the block on new reservations and extensions while the user is late (pretp. 5 and 16);
- the M7 and M8 overdue notices;
- the overdue and "ugrožava N" columns in W11;
- W12 variants;
- W15 Zatvaranje (it uses the part of `setEquipmentStatus` that applies);
- the W1 overdue counter.

**Testable afterwards:** with the dev tool, user A becomes overdue. User B is warned and swaps to another item, or the admin closes A's rental and B is told the item is back. Expiry produces Otkazano/not_returned when the slot was blocked.

### S7. Equipment lifecycle and problem reports

**Features:** the full `setEquipmentStatus` with the cancellation preview, W9, W10 (kontrola list and modal), M16 from a reservation (camera only, inside the pickup window, linked to the previous rental, pretp. 17 and 35), W14 decisions, and the W1 reports counter.

**Testable afterwards:** Tok 2 fully. The item gets status Na održavanju, 2 reservations are cancelled, and their users are notified.

**Spike Stripe and the PDF here, before S8 (see section 5).**

### S8. Payments

**Features:**
- M13 card: a Checkout Session from a `"use node"` action, a webhook `httpAction` in `http.ts`, and the return to the app through the `bumerang` scheme;
- M13 predračun: a PDF with the NBS IPS QR;
- W16 Evidencija uplate;
- the day-5 reminder and the day-7 block on new reservations;
- the M14 detail with the "Plati" button;
- `payment_received` notifications.

**Testable afterwards:**
- Tok 1 steps 13–14 with a Stripe test card;
- a predračun scanned by a banking app or the NBS validator;
- the admin records a payment by poziv na broj, and the user can book again.

### S9. Push and finishing

**Features:**
- expo-notifications, token registration after login, token removal on Odjava, a push action with receipt pruning;
- every empty and error state the audit found missing;
- the full seed scenario written from the rules;
- consistent strings;
- README and CLAUDE.md updates.

### Why this beats the alternatives

**All backend first.** About 30 mutations would be written without a caller, and nothing could be demoed for weeks. The many UI-driven questions (what "ugrožava" counts, the preview counts, the swap list) would surface only once the screens get built, which means rework. An AI assistant also writes large untested backends that look plausible but are wrong. Here every mutation gets a caller and a test in the same slice.

**One app at a time.**
- **Web first fails** because the admin mostly manages data the mobile user creates: rentals, return photos, reports, payments. W11–W16 would need a large fake seed that later conflicts with the real flows.
- **Mobile first fails** because the catalog needs equipment created by the admin (W7), and closure (W15) is the only exit for a lost item.

**Vertical slices along the critical path.**
- They put the risky parts (time rules, occupancy, the job runner, camera, Stripe) under test early.
- They keep the system demoable after each slice, which is useful for the thesis mentor.
- They let each spec question be decided just before it is needed (section 4).
- The shared core (C1–C5) is built once, because about 20 features rely on the same three rules: time, occupancy and pricing.

---

## 4. Open questions to decide, and when

Record each decision as one line added to pretp. 1–47, so the spec and the code agree.

### Before S0
1. **Timezone.** All rules use Europe/Belgrade with DST, and instants are stored in UTC. Amounts use elapsed time, so DST does not change them. The "60 sati" in pretp. 21 is only an illustration.
2. **Rounding.** Minutes = ceil of elapsed time. Rounding is half-up. 0 din is possible.
3. **Interval edges.** All intervals are half-open:
   - working hours [08:00, 20:00);
   - pickup window [`pickupWindowStart`, reservedEnd);
   - at reservedEnd the expiry job wins.
4. **Occupancy by state.** As in the C3 table. An overdue rental does not block slots after its reservedEnd.
5. **Job runner.** A one-minute cron with stamps, not per-item scheduling.
6. **Reference number.** Assigned when the reservation is created. A yearly counter gives "97 CC-YYYY-NNNN" with valid control digits.
7. **Username and form of address.** Usernames are ASCII `[A-Za-z0-9_]`, compared case-insensitively. Address the user informally ("ti") everywhere, as the wireframes do.

### Before S1
- Password rules: 8 characters, plus the common-password list and no leading or trailing spaces, as an addition to pretp. 41.
- Phone input ignores spaces and dashes.
- The seed admin goes through the same validation as registration.
- The demo account "marko.p" becomes "marko_p".

### Before S2
- The 30-day limit is by date (today + 30), not timestamp.
- Slots of today that already started are not free.
- The catalog term filter treats an item that is overdue with someone else as free, but marks it.
- The filter sheet shows all six types.

### Before S3
- **The limit of 5** counts every reservation in state reserved, including one whose slot is running but has not been picked up.
- **The "kasni" block** applies when the user has an active rental past its reservedEnd.
- **The unpaid block** starts at the start of the day (actualEnd + 7) in Belgrade time. It blocks only new reservations, not pickup, swap or extension.
- **A reservation created inside its own pickup window** gets `pickup_available` immediately.

### Before S4
- **Isteklo versus Otkazano/not_returned.** Isteklo when nobody picked it up although the item was free. Otkazano/not_returned when the tick or `reevaluateEquipment` saw a late predecessor during the slot, recorded in `slotBlockedByPredecessor`.
- **Pickup notification time.** It goes out when the window opens, clamped to 08:00. For a Monday 08:00 slot that is the opening minute.

### Before S5
- **QR payloads** are typed: `bumerang:eq:<random>` and `bumerang:place:<code>`. An unknown code gives "ne prepoznaje". Another item's code gives "pripada drugom uređaju".
- **Pickup at exactly reservedEnd** is not allowed.
- **Return at 20:00:00** is not allowed.
- **Early pickup** starts billing then, but does not extend occupancy backwards.
- **Photos** are compressed on the client to JPEG under 5 MB.
- **The 1-hour reminder** is skipped when pickup happens within the last hour.

### Before S6
- **"Danas ili sutra"** (pretp. 43): today or the next working day. Also decide whether a daily 08:00 job resends warnings to reservations that have newly become "sutra".
- **"Ugrožava N"**: the reservations in state reserved on that item that start before the end of the next working day. All future ones is the alternative.
- **The first overdue notice at reservedEnd** is sent even when that is 20:00. Later 30-minute reminders go out only during working hours.
- **Swap candidates**: same type, status Dostupna, a different item, no overlap. If the window is already open, the candidate must be free now.
- **Closing with status Dostupna** counts as a return for `reevaluateEquipment`.
- **What the kontrola list shows for an item held by an overdue user**: "kasni od <reservedEnd>".

### Before S7
- **Status-change reason from a report**: "Prijava problema: " + the description shortened to fit 200 characters, plus the report id. The 5–200 limit applies only to text the admin types.
- **The previous rental** is the latest active, completed or closed rental of the item, if any.
- **A decision equal to the current status** writes no history row, but the report still becomes Obrađena.
- **Other new reports on the same item** stay Nova.
- **Reports from a Zatvoreno rental** are allowed, with no time limit.
- **Due dates** are calendar dates. An item is due when today ≥ the due date.

### Before S8
- **Stripe minimum charge** (about 55–60 din). Below it, offer only the predračun.
- **A declined card and a cancelled payment** get one message, as 6/Plaćanje already says.
- **Duplicates**: a card payment that arrives for an already paid rental keeps the first payment and is flagged on W12 (pretp. 26). Recording a predračun payment expires the open Checkout Session.
- **The fictitious account** needs a valid MOD 97 check, yet must not belong to a real person. This is a deliberate choice (pretp. 25), so pick something like a 000-prefixed bank code.
- **Fixed IPS fields**: the šifra plaćanja (SF) and the purpose text.
- **Where the PDF is generated**: a Convex node action that stores the PDF once, or on the device.
- **Closing a rental worth 0 din** also marks it Plaćeno (pretp. 23 takes precedence over 6/Zatvaranje).

### Before S9
- **What the push carries**: the same title and body as the in-app notification.
- **Token removal**: tokens are deleted on Odjava, and dead tokens are pruned from receipts.

---

## 5. Risky integrations and when to spike them

Each spike is half a day to a day, in a throwaway branch, before the slice that needs it.

### Scheduled jobs and time (in S0, no separate spike)
- Check that the chosen Belgrade conversion works in the Convex V8 runtime and in convex-test's edge runtime.
- Build `runTick(ctx, now)` in S4.
- Highest logic risk. It is covered by unit tests, not by a spike.

### Camera, QR scanning and the development build (spike right after S3)
- Install `expo-camera`, `expo-image-picker` and `expo-image-manipulator` with `bunx expo install`.
- Remote push and native modules do not work in Expo Go, so a development build is needed.
- On Windows, build Android locally with `npx expo run:android` or EAS. iOS needs EAS and a paid Apple account.
- **Spike goal:** scan a QR in a dev build, take three photos, compress them, upload them to Convex storage, and validate the metadata on the server.
- Generate the `expo-notifications` push token in the same dev build, to catch credential problems (FCM v1) early, even though push ships in S9.

### Stripe test mode and webhook (spike during S6 or S7, at the latest before S8)
- Create a Checkout Session from a `"use node"` action, amount in para, currency RSD (check that the test account accepts it).
- Add `convex/http.ts` with `constructEventAsync` signature checking, using STRIPE_WEBHOOK_SECRET on the deployment.
- Open the page with `WebBrowser.openAuthSessionAsync` and return to `bumerang://`.
- Show "čeka se potvrda" until the webhook flips the payment status.
- Check the minimum charge.
- Webhooks need a public URL. Convex `.convex.site` already provides one, so no tunnel is needed.

### PDF and NBS IPS QR (spike before S8)
- Build the IPS payload: K:PR|V:01|C:1|R|N|I:RSD…|SF|S|RO:97… Write a unit test and check it once against the NBS validator.
- Use pdf-lib with an embedded Unicode TTF, because the standard fonts lack č, ć and đ.
- Generate the QR with the `qrcode` package.
- Store the PDF and serve it again on later downloads.
- Save and share on the device with `expo-sharing`.

### Push (S9)
- Send through the Expo push API from an action.
- Check receipts and prune dead tokens.
- Delete the token on Odjava.
- Low risk because pretp. 43 already falls back to the in-app list.

### Admin QR stickers (S1)
- Use the `qrcode` package and a print-friendly route.
- Low risk.

---

## Files that matter

- `D:/Projects - master ETF/bumerang-admin/packages/backend/convex/schema.ts`: C0 changes.
- `D:/Projects - master ETF/bumerang-admin/packages/backend/convex/auth.ts`: remove the library `changePassword` export (S1).
- `D:/Projects - master ETF/bumerang-admin/packages/backend/convex/lib/`: new `time.ts`, `pricing.ts`, `occupancy.ts`, `rentalState.ts`, `messages.ts` and `notify.ts`, next to the existing `auth.ts`, `accounts.ts` and `validation.ts`.
- `D:/Projects - master ETF/bumerang-admin/packages/backend/convex/seed.ts`: becomes the idempotent seed action.
- New files: `crons.ts`, `jobs.ts`, `files.ts`, `http.ts`.
- `D:/Projects - master ETF/bumerang-admin/apps/mobile/src/app/(app)/`: replace the Expo template with the five tabs.
- `D:/Projects - master ETF/bumerang-admin/apps/admin/app/(admin)/`: navigation shell and pages.

## Wireframe coverage

### mobile-a

- **partial** M1 Registracija: Main form has all fields from 6/Registracija: Ime, Prezime, Kontakt telefon, Fakultetski email (help: "etf.bg.ac.rs ili student.etf.bg.ac.rs"), Korisničko ime (help: "3–20 znakova, slova, cifre i _. Kasnije se ne menja."), Lozinka (help: "Najmanje 8 znakova"), Potvrda lozinke, button "Napravi nalog" that goes to m-prijava. No error is shown anywhere: no empty field, bad phone or email, email outside the domain, username taken, email taken, short password or mismatched passwords. No success message ("nalog kreiran") is shown before the screen returns to Prijava. The sample username contradicts ogr. 12 (see mismatches).
- **full** M2 Prijava: Username and password fields; "Prijavi se" goes to m-katalog as 6/Prijava says. m-greska-prijava shows one combined message for a wrong account or a wrong password: "Pogrešno korisničko ime ili lozinka." It also lists the other messages: empty field "Unesi korisničko ime.", admin account "Ovaj nalog se koristi u veb aplikaciji.", and no connection "Nema veze sa serverom. Akcija nije izvršena." (pretp. 47). This covers every error the spec lists.
- **full** M3 Odjava: m-profil has "Odjavi se" (btn danger), which goes to m-prijava. The spec lists no errors and no confirmation step.
- **partial** M4 Izmena profila: Shows the username as read-only ("marko.p · korisničko ime se ne menja") and editable Ime, Prezime, Kontakt telefon, Email, plus "Sačuvaj izmene". Not shown: the save confirmation ("potvrđuje da su sačuvane") and any per-field error (empty or invalid field, email outside the faculty domain, email used by another account). The Email field has no domain hint here, unlike registration.
- **partial** M5 Promena lozinke: Fields Trenutna lozinka, Nova lozinka (help "Najmanje 8 znakova"), Potvrda nove lozinke. The inline error "Lozinke se ne poklapaju." and the note "Nova lozinka važi od sledeće prijave." match the spec. Not shown: the wrong current password error and the success confirmation ("Promeni lozinku" just returns to m-profil). The too-short error is only implied by the help text.
- **partial** M6 Katalog opreme: m-katalog has name search ("Pretraži opremu"), type chips (Sve, Kamera, Mikrofon, Laptop, Projektor, Stativ, Ostalo) and a photo + name grid, as in 6/Katalog. m-katalog-filter is a bottom sheet "Slobodno u terminu" with Dan (help "Radni dan, najviše 30 dana unapred"), Od/Do, type chips, and the info line "Prikazuje se samo oprema slobodna u celom terminu. Izborom stavke odmah se priprema rezervacija." Not shown: the empty result state, the invalid-term error, the catalog with an active term filter, and selecting an item that goes straight to a prepared reservation. Every catalog card links to m-detalji. The filter sheet's type chips leave out Projektor and Ostalo.
- **partial** M7 Detalji opreme i kalendar: Shows the photo, name, type tag "Kamera", description, "300 din po satu", a day strip (Sre 2 to Pon 7) and 12 hourly slots 08–09 to 19–20 marked free or busy. The legend says "Ko je rezervisao se ne prikazuje." (pretp. 3). Weekend days are only styled as disabled ("day off"). The "neradni dan" message from the spec never appears. Not shown: the notice that the equipment is currently overdue with another user (6/Detalji), and today's already-started slots shown as unavailable.
- **partial** M8 Rezervacija: Day strip, slot selection, Početak/Kraj selects, and the summary "Trajanje 3 sata", "Procena 900 din" (300 × 3, matches pretp. 18 and Tok 1). Help: "Cena po satu je zaključana sada" (pretp. 19). The success screen "Termin je rezervisan" shows the tag Rezervisano and "Preuzimanje od 09:00". The error screen shows the race message "Termin više nije slobodan. Drugi korisnik je upravo rezervisao 12–13." and lists the other reasons: Neplaćen iznos (>7 dana), Kašnjenje, Limit (5), Van raspona, Povučena oprema. Not shown: the warning before confirmation that the equipment is overdue with another user, and a distinct reason for a non-working day or a start in the past. Both fall under the generic "Van raspona" text.
- **partial** M9 Moje rezervacije, otkazivanje i zamena primerka: The list shows equipment, day and hours with the tag Rezervisano, the counter "3 od najviše 5 predstojećih", and the overdue warning "Oprema kasni. Prethodni korisnik je još nije vratio." with "Zameni primerak" and "Otkaži". The cancel confirmation dialog reads "Otkazati rezervaciju?" with Odustani/Otkaži and "Otkazana rezervacija ostaje u istoriji, bez iznosa." (pretp. 44). m-zamena lists free items of the same type with name, photo, price per hour and the new estimate including the difference ("300 din/h · procena 600 din (+100)"), plus "Važi cena izabranog primerka u trenutku zamene." (pretp. 7, 19), "Potvrdi zamenu" and "Zadrži postojeću" (cancel). Not shown: the no-free-item state and the state where the chosen item was taken in the meantime.

Confirmed findings:

- [major] m-registracija, m-prijava, m-profil, Main.dc.html (ogr. 12, pretp. 39, 6/Registracija): The sample username is "marko.p" (registration value, login value, profile "marko.p · korisničko ime se ne menja", Main "Test nalog: marko.p / lozinka123"). The registration screen shows this value right next to its own help text "3–20 znakova, slova, cifre i _". Spec: Korisničko ime ima od 3 do 20 znakova, od slova, cifara i donje crte. A dot is not allowed, so registration must reject "marko.p".
- [major] 6/Registracija: none of the listed errors is shown (prazno polje, neispravan email ili telefon, email van fakultetskog domena, zauzeto korisničko ime, email koji već koristi drugi nalog, kratka lozinka, različite lozinke). There is also no success message that the account was created before Prijava opens.
- [minor] 6/Izmena profila: no save confirmation and no per-field error (empty or invalid field, email outside the faculty domain, email already in use).
- [minor] 6/Promena lozinke: no wrong current password error and no success confirmation. Only "Lozinke se ne poklapaju." is shown.
- [minor] 6/Katalog opreme: no empty result state (nijedna oprema ne odgovara pretrazi i filterima) and no invalid-term error from the term filter (non-working day, end not after start, more than 30 days ahead).
- [minor] 6/Katalog opreme: no catalog view with an active term filter, and no path showing that picking an item there opens a prepared reservation for that term.
- [major] 6/Detalji opreme i kalendar: no notice that the equipment is currently overdue with another user ("u prekoračenju kod drugog korisnika", without a name).
- [minor] 6/Detalji opreme i kalendar: weekend days are only drawn as disabled chips, and the "neradni dan" message is never shown. No example of today's already-started slots being unavailable.
- [major] 6/Rezervacija: no warning before confirmation that the equipment is overdue with another user.
- [minor] 6/Rezervacija: no distinct rejection message for a start in the past or a non-working day. Only the generic "Van raspona" text exists.
- [minor] 6/Moje rezervacije: no state for "nema slobodnog primerka istog tipa" (user can wait or cancel) on m-zamena.
- [minor] 6/Moje rezervacije: no state where the chosen replacement item was taken in the meantime and the other items are offered.

Minor mismatches:

- m-katalog-filter (6/Katalog opreme): The type chips in the "Slobodno u terminu" sheet are "Sve, Kamera, Mikrofon, Laptop, Stativ".
- m-greska-rezervacija (6/Rezervacija): The Limit message is „Već imaš 5 predstojećih rezervacija.“
- m-greska-rezervacija (6/Rezervacija, pretp. 1, pretp. 2): A single "Van raspona" message, „Radnim danom 08–20, najviše 30 dana unapred.“, stands in for every range error.

In wireframes but not in spec:

- m-rezervacije: the counter "3 od najviše 5 predstojećih". The spec does not ask for it, but it fits pretp. 5.
- m-rezervacije: a segmented control "Predstojeće | Istorija" on the Rezervacije tab links to m-istorija. m-profil also has a link "Istorija i plaćanja". The spec does not describe navigation entry points.
- m-rezervacija-ok and m-rezervacija-detalj show the pickup window ("Preuzimanje od 09:00", "od 09:00 do 13:00") and "Mesto: Mesto za preuzimanje i vraćanje". This is derived from pretp. 8-9 but is not listed in the data of 6/Moje rezervacije.
- m-zamena shows the price difference next to each new estimate ("(+100)", "(−200)"). The spec asks only for the new estimate.
- m-greska-rezervacija has a shortcut button "Plati neplaćeni iznos" that goes to m-placanje. 6/Plaćanje names only three payment entry points: after return, from history detail, and from the unpaid reminder.
- m-rezervacije: the overdue reservation card has inline "Zameni primerak" and "Otkaži" buttons and is not a link to the detail screen. The spec says actions are offered after the reservation is selected.
- m-rezervacija-detalj: a "Prijavi problem" button with the help line "prijava te štiti od tuđe štete". This is feature 16 (pretp. 17, 35), outside this scope but placed on an in-scope screen.
- m-katalog-filter has its own type chips and a "Poništi filter" button. The spec mentions neither a duplicate type filter in the term sheet nor a reset action.
- m-prijava: the tagline "Oprema fakulteta, uvek vraćena na vreme" and the prototype-only links "Primer greške pri prijavi" and "Primer: termin je u međuvremenu zauzet". These are demo navigation, not product UI.
- canvas.json contains no designer notes for the in-scope artboards, only section titles such as "Prijava, katalog i rezervacija", "Moje rezervacije i preuzimanje" and "Stanja i greške".

### mobile-b

- **partial** 10. Potvrda preuzimanja: Main flow is shown: reservation detail ("Preuzimanje od 09:00 do 13:00" for 10:00–13:00, correct per pretp. 8), then QR scan, then m-aktivno with "Preuzeto ... u 09:40". m-greska-preuzimanje shows the late-predecessor case with "Zameni primerak" and "Otkaži rezervaciju", plus messages for Prerano ("Preuzimanje je moguće od 09:00."), Tuđi termin u toku ("Oprema je zauzeta do 10:00."), Pogrešan kod, Kamera, and "U svim slučajevima rezervacija ostaje Rezervisano." The pre-pickup problem report is linked from m-rezervacija-detalj. Missing: the no-connection message, which 6/Potvrda preuzimanja names explicitly, and the Isteklo / Otkazano ("oprema nije vraćena") outcome notifications. The history list does show Isteklo and Otkazano tags.
- **partial** 11. Aktivno iznajmljivanje i produženje: m-aktivno shows equipment, start (09:40), duration (1 h 25 min), current amount (425 din = 300×85/60, correct), reserved end, and actions Produži / Prijavi problem / Vrati opremu. m-prekoracenje shows the overdue tag "Prekoračenje", "Kasniš 40 min" (numbers consistent: 165 min × 100/60 = 275 din) and a disabled Produži, so it covers "no extension in overdue". m-produzenje shows the busy-hour case: "Sat 14–15 je zauzet, pa je produženje moguće najviše do 14:00." with "cena ostaje 300 din/h". Not shown: choosing among several active rentals, rejection of a new end after 20:00, extension blocked because the user is late with other equipment, and extension blocked because the admin sent the equipment to maintenance or excluded it.
- **partial** 12. Vraćanje opreme: The QR scan of the place, then 1–3 camera photos ("2 od najviše 3", "Galerija nije dostupna..."), then a result with "Završeno" + "Neplaćeno", 950 din with the formula "300 din/h × 190 min ÷ 60", "Ostatak termina je oslobođen" and an immediate payment offer. These all match 6/Vraćanje opreme and Tok 1. Error screen covers no photo ("Fotografija je obavezna... Iznajmljivanje je i dalje aktivno."), Van radnog vremena, Pogrešan QR kod, Bez veze ("Vraćanje nije zabeleženo, obračun teče dalje."). Missing: camera permission denied message ("dozvola potrebna za vraćanje"). The 3-photo cap is only implied by the counter.
- **full** 13. Plaćanje: m-placanje shows equipment, duration and amount with two methods, Karticom (Stripe) and Po predračunu, plus "Iznos se plaća ceo, odjednom." m-stripe is marked as an external page in test mode. m-placanje-ok shows Plaćeno, method and time. m-predracun has primalac, račun primaoca tagged "primer", iznos, model 97 and poziv, svrha, NBS IPS QR with label, PDF save/print, and "Status ostaje Neplaćeno dok administrator ne evidentira uplatu." m-greska-placanje covers a declined card, cancelling on Stripe, a real card in test mode, "Već plaćeno", and Bez veze. Retry and the switch to predračun are offered. Every case in 6/Plaćanje is present.
- **partial** 14. Istorija iznajmljivanja: The list shows Završeno/Zatvoreno items with date, duration, price and payment tag, and Otkazano/Isteklo items with date and reserved slot and no amount (pretp. 44). Amounts are consistent: 375 din for 125 min at 180 din/h, and 183 din for 110 min at 100 din/h. The detail for a Završeno + Plaćeno rental shows return photos and "Prijavi problem sa ovom opremom". Missing: the empty-history state; a detail for a Zatvoreno rental with the admin note (the Stativ "zatvorio administrator" row links to the same Kamera detail); and a detail for an unpaid rental with a pay action (the unpaid row links straight to m-placanje).
- **partial** 15. Obaveštenja: The list shows text, time, an unread dot, "2 nova", and tap targets. Types shown: uplata primljena (card), iznajmljivanje završeno, 1h-before reminder with an extension offer, iznajmljivanje počelo, preuzimanje moguće (09:00 for a 10:00 start, correct), the day-5 unpaid reminder (dates consistent: completed 27.11, reminder 2.12, block from 4.12), prethodnik kasni, and otkazano zbog održavanja. Types listed in 6/Obaveštenja but not shown: overdue reminders at the end time and every 30 min with duration and amount; rezervacija istekla; otkazano zbog nevraćene opreme; administrator zatvorio iznajmljivanje (with note); prethodnik vratio opremu; and payment recorded by the admin for a predračun. The empty-list state is also missing. One timing mismatch is listed under mismatches.
- **partial** 16. Prijava problema: Only the happy-path form for an active rental exists: context "Aktivno iznajmljivanje · od 09:40", description with the counter "63 / 300" (the count is correct), one photo with "Snimi kamerom" / "Izaberi iz galerije", "JPG ili PNG, do 5 MB", and "Prijava ne menja status opreme." Missing: the reservation variant (camera only, pickup-window context); all validation errors (description <10 or >300, no photo, wrong format, >5 MB, camera permission); and the success confirmation. "Pošalji prijavu" just returns to m-aktivno. Note: m-greska-prijava is the login error screen, not a problem-report error.

Confirmed findings:

- [minor] m-obavestenja (pretp. 43; 6/Obaveštenja (prethodnik kasni bullet)): "Oprema kasni sa vraćanjem — Mikrofon za petak 09–11 još nije vraćen. Možeš da zameniš primerak." timestamped "Juče, 16:30". The same screen dates today as Čet 3. 12., so this was sent Wed 2. 12. for a Fri 4. 12. reservation. Spec: The warning that a predecessor is late is sent immediately only for reservations today or tomorrow. For later reservations it is sent when the pickup window opens (here Fri 08:00), in place of the "preuzimanje moguće" notification.
- [major] m-prijava-problema (reached from m-rezervacija-detalj "Prijavi problem") (pretp. 35; pretp. 17; 6/Prijava problema): The reservation detail links to the same form, which shows context "Aktivno iznajmljivanje · od 09:40" and offers both "Snimi kamerom" and "Izaberi iz galerije". Spec: A report filed from a reservation before pickup must use a photo taken with the camera (no gallery), because it proves the state of the equipment at that moment. It is allowed only in the pickup window, and the system also links it to the last previous rental.
- [minor] Potvrda preuzimanja: no-connection message (6/Potvrda preuzimanja names it explicitly). m-greska-preuzimanje lists Prerano, Tuđi termin, Pogrešan kod and Kamera, but no "Bez veze".
- [minor] Aktivno iznajmljivanje: list for choosing among several active rentals ("Ako korisnik ima više aktivnih iznajmljivanja, bira jedno sa liste").
- [minor] Produženje: blocked because the user is late returning other equipment ("produženje nije moguće dok je ne vrati"; pretp. 5, 16).
- [minor] Produženje: blocked because the admin sent the equipment to maintenance or excluded it (pretp. 30).
- [minor] Vraćanje opreme: camera permission denied ("dozvola je potrebna za vraćanje").
- [minor] Istorija: empty state ("istorija je prazna").
- [minor] Istorija: detail of a Zatvoreno rental showing the admin note.
- [minor] Istorija: detail of an unpaid Završeno/Zatvoreno rental with the pay action.
- [minor] Obaveštenja: empty list.
- [minor] Obaveštenja: overdue reminders at the reserved end and every 30 min with lateness and current amount, sent only in working hours.
- [minor] Prijava problema: validation errors for description shorter than 10 or longer than 300, missing photo, wrong format (not JPG/PNG), photo over 5 MB.
- [minor] Prijava problema: camera permission denied when the photo must be taken with the camera.
- [minor] Prijava problema: success confirmation ("prijava je poslata"). "Pošalji prijavu" just returns to m-aktivno.
- [minor] Prijava problema: reservation (pre-pickup) variant, camera only, inside the pickup window.

Minor mismatches:

- m-istorija (6/Istorija iznajmljivanja): The unpaid row "Laptop Dell Latitude 1 ... 375 din Neplaćeno" links directly to m-placanje.dc.html. The Zatvoreno row (Stativ) links to the Kamera/Završeno detail.
- m-istorija (6/Istorija iznajmljivanja ("svaku sa stanjem"); ogr. 9): Finished rows show only the payment tag ("Plaćeno" / "Neplaćeno"). The Kamera row shows no state, and the closed row says "zatvorio administrator" in the subtitle.
- m-aktivno (ogr. 9): Header tag "U toku".

In wireframes but not in spec:

- m-placanje: "Visa" / "Mastercard" brand tags on the card option. The spec only says payment goes through Stripe.
- m-istorija-detalj: shows "Poziv na broj 97 26-2026-1043" on a card-paid rental in the mobile app. The spec lists poziv na broj in the predračun and the admin rental detail, not in the user history detail.
- m-predracun: "Podeli ili odštampaj" adds sharing. The spec says sačuvati, odštampati, or scan the QR.
- m-preuzimanje: per-device sticker location hint "nalepnica je na dnu kućišta". This implies a data field (sticker location) that the equipment data model in 6/Dodavanje opreme does not have.
- m-vracanje-qr: place-specific hint "Kod je iznad police za opremu" (static copy, harmless).
- m-stripe: "Simuliraj uspešno plaćanje" / "Simuliraj odbijenu karticu" buttons and the "iznajmljivanje #1043" label. These are prototype controls, not app UI.
- m-aktivno: "Pogledaj stanje prekoračenja" link. This is prototype navigation; the real app switches to the overdue state automatically.
- m-istorija: history lives as an "Istorija" segment under the "Rezervacije" tab ("Predstojeće" / "Istorija"), not as its own section. The spec does not prescribe navigation.
- m-placanje-ok: "Nazad u katalog" action and the note "Potvrda je stigla i u obaveštenja" (consistent with the spec, just extra copy).
- m-greska-preuzimanje: the late-predecessor example names a "mikrofon", while the m-preuzimanje flow it is linked from is for "Kamera Sony ZV-E10". The sample data is inconsistent; this is not a spec issue.
- m-predracun / m-istorija-detalj: the sample poziv na broj "26-2026-1043" may not carry valid MOD 97 control digits (a quick ISO 7064 check of 20261043 gives 79). This is sample data only, not verified against the exact NBS algorithm the implementation will use.

### web

- **partial** W1 Prijava: The main flow is shown: Korisničko ime, Lozinka, 'Prijavi se', which links to w-oprema, matching 6/Prijava (success opens Pregled opreme). The role-mismatch message appears only as static help text ('Nalog korisnika ovde nije prihvaćen: „Ovaj nalog se koristi u mobilnoj aplikaciji.“'), not as an error state. The empty-field error and the single wrong-credentials message (same text for an unknown account and a wrong password) are not shown.
- **full** W2 Odjava: Every sidebar has an 'Odjava' link to w-prijava. The spec lists no errors.
- **full** W3 Izmena profila: Korisničko ime is read-only with 'Ne može se menjati.' Ime, Prezime, Kontakt telefon and Email are editable. An inline phone error is shown: 'Telefon treba da ima od 9 do 15 cifara.' That sets the inline-error pattern for the other fields. Not shown: the 'email already used' error and the save confirmation.
- **full** W4 Promena lozinke: A panel with Trenutna lozinka, Nova lozinka ('Najmanje 8 znakova') and Potvrda nove lozinke. No error example (wrong current password, too short, mismatch) and no success message is drawn. The inline-error pattern from the profile panel covers them trivially.
- **partial** W5 Pregled opreme: The list shows all equipment regardless of status, with name, type and status. The overdue-control marker is shown ('Kasni 6 dana', 'Kasni 2 dana'). There is a name search and Tip/Status filters. Links exist to Dodaj opremu, detail, Izmeni, Status and Spisak za kontrolu. The three counters from pretp. 36 appear as statpills. Only gap: the 'no equipment matches' empty state is not shown.
- **partial** W6 Detalj opreme i istorija statusa: Shown: data, current status, period, last control and next due date. Status history has Vreme, Promena (old→new), Razlog and Administrator, and the first entry is 'dodavanje opreme'. Also shown: the equipment's problem reports and the buttons Štampaj QR, Izmeni, Promeni status and Kontroliši. Gap: the control-history table has no Administrator column (see mismatches). The empty control history is not shown, but that state is trivial.
- **full** W7 Dodavanje opreme: All fields from the spec are present. A price error is shown inline ('Cena mora biti ceo broj veći od 0.'). Hints are given for the period ('od 7 do 365') and the photo ('JPG ili PNG, najviše 5 MB'). Info text covers status Dostupna, the QR code and the first control date. 'Sačuvaj i generiši QR' leads to the detail page.
- **full** W8 Izmena opreme: Fields are prefilled. The photo is kept unless replaced ('Zameni fotografiju'). Info text: 'Nova cena važi samo za nove rezervacije, postojeće zadržavaju 250 din. Novi period kontrole računa se od poslednje kontrole. Status se menja posebnom akcijom.' Errors are the same as in Dodavanje, which already shows them.
- **full** W9 Promena statusa opreme: A modal offers the three statuses with descriptions and a reason textarea with a '30 / 200' counter. A cancellation preview reads 'Biće otkazane 2 rezervacije (4. 12. 09–11 i 7. 12. 12–14). Korisnici dobijaju obaveštenje.' There is an Odustani button. The reason-length error (5–200) is not drawn, but the web inline-error pattern implies it. The change back to Dostupna, which also records a control with outcome ispravna, is reflected only in the control history on w-oprema-detalj ('pri vraćanju u Dostupna').
- **partial** W10 Redovna kontrola opreme: Shown: a 'Dospela' section sorted by days overdue, a 'Dospeva u narednih 7 dana' section, columns for last control and due date, and equipment at a user shown with 'Kod korisnika do 16:00' and no Kontroliši button. The modal offers Ispravna / Na održavanje / Isključiti, a note field, the next due date and Odustani. Missing: the cancellation-count preview when the outcome is na održavanje or isključiti; the note error; the empty list ('trenutno nema opreme za kontrolu'). The note hint leaves out the 5-character minimum.
- **partial** W11 Pregled iznajmljivanja: Columns: Korisnik, Oprema, Početak, Kraj, Iznos (current or final; '—' for Rezervisano), Stanje, Plaćanje and the overdue marker. 'ugrožava 1 rezervaciju' appears on the overdue active rental. Filters: stanje, plaćanje, oprema, korisnik, plus a poziv na broj search. Amounts check out: 275, 1.020, 950, 375 and 18.700 din all follow pretp. 18. Missing: the no-results state. The Zatvoreno row has no overdue marker.
- **partial** W12 Detalj iznajmljivanja: Only the active, overdue variant is drawn. It shows user data, reserved and actual times, the running amount at the price fixed at reservation, an empty-photos placeholder, 'Nema prijava za ovo iznajmljivanje.' and 'Zatvori iznajmljivanje'. Not drawn: the Završeno/Zatvoreno variant with return photos, final amount, payment status, poziv na broj, payment method and date when paid, the admin's closing note, and starting Evidencija uplate from the detail page for a Neplaćeno rental.
- **partial** W13 Kalendar rezervacija: The day view has one column per item and rows from 08:00 to 19:00 (12 slots), with user and state on each block. There is an equipment filter and a Dan/Nedelja toggle. Help text: 'Otkazane i istekle rezervacije se ne prikazuju. Aktivno iznajmljivanje u prekoračenju zauzima vreme do trenutnog sata.' Read-only. Not drawn: the week view, the weekend (no slots), the empty-period message, and a Zatvoreno block or legend entry.
- **full** W14 Prijave problema: The list puts Nova first, then Obrađena. The detail shows photo, description, user, time, source, and the previous rental with return photos and an 'Otvori iznajmljivanje' link. The three decisions are offered. The confirmation shows the new status, the history reason, 'Prijava postaje Obrađena' and 'Biće otkazane 2 rezervacije' with Odustani, which matches Tok 2. Counters appear in the sidebar. Minor gaps: Obrađena rows are not clickable (no read-only view), and the 'Bez mera' and 'already not Dostupna' paths are not drawn (trivial).
- **full** W15 Zatvaranje iznajmljivanja: The modal is opened from the detail of an overdue active rental. It has a note, a choice of Dostupna, Na održavanju or Isključena with explanations, 'Biće otkazana 1 rezervacija (Ivana Ilić, danas 17–19). Konačan iznos: 275 din.', the text 'stanje postaje Zatvoreno, a plaćanje Neplaćeno' and Odustani. The note has no 5–200 hint and no error is drawn (see missingStates).
- **partial** W16 Evidencija uplate: Lookup by poziv na broj with 'Pronađi'. The card shows equipment, user, Neplaćeno, end time and amount. The date field has the hint 'Ne u budućnosti ni pre 1. 12. 2026.', with 'Proveri da uplaćeni iznos odgovara: 375 din. Delimične uplate se ne evidentiraju.' The modal opens from the list header and from the inline 'Evidentiraj' link. Missing: poziv na broj not found, already paid (with when and how), and the invalid-date error.

Confirmed findings:

- [minor] w-oprema-detalj (6/Detalj opreme i istorija statusa): The 'Istorija kontrola' table has only the columns 'Vreme', 'Ishod', 'Napomena'. Spec: Each control shows 'vreme, ishod, napomena i administrator'. Redovna kontrola also records the administrator with each control.
- [minor] w-kalendar (pretp. 11, pretp. 10, ogr. 9, 6/Kalendar rezervacija): The Mikrofon Rode column on Thursday 3. 12. shows 'J. Jovanović 12–14 · Rezervisano'. On the same screen the current time is 16:40: the Stativ block reads 'od 13:55, rez. do 16:00, Prekoračenje 40 min', and w-iznajmljivanja says 'Stanje u 16:40'. w-oprema-detalj for this microphone lists only 'Predstojeće: 2 rezervacije (4. 12. i 7. 12.)'. Spec: A reservation not picked up by its reserved end becomes Isteklo, or Otkazano when the equipment was not free. The calendar does not show cancelled or expired reservations.
- [minor] Global (pretp. 47): no web screen shows the 'no connection to the server' error.
- [minor] w-prijava: the error for an empty username or password field.
- [minor] w-prijava: the uniform wrong-credentials message (same text for an unknown account and a wrong password).
- [minor] w-profil: the error for an email already used by another account.
- [minor] w-profil: the save confirmation after editing profile data.
- [minor] w-profil (password): errors for a wrong current password, a new password that is too short, and a mismatched confirmation, plus the success confirmation.
- [minor] w-oprema: the 'no equipment matches the search/filters' state.
- [minor] w-status: error for a missing reason or one shorter than 5 or longer than 200 characters. The counter '30 / 200' shows no minimum.
- [minor] w-kontrola: the empty list 'trenutno nema opreme za kontrolu'.
- [minor] w-kontrola: equipment that is at a user who is already overdue. The Stativ row says 'Kod korisnika do 16:00' while other screens show that rental overdue at 16:40. The spec does not define what 'do kada je zauzeta' shows in this case.
- [minor] w-kontrola-modal: the cancellation-count preview before confirming the na održavanje or isključiti outcome.
- [minor] w-kontrola-modal: the error for a missing note, or one that is too short or too long.
- [minor] w-iznajmljivanja: the 'no rental matches the filters' state.
- [minor] w-iznajmljivanje-detalj: a Završeno detail with return photos, final amount, payment status and poziv na broj.
- [minor] w-iznajmljivanje-detalj: a Plaćeno detail with payment method and date.
- [minor] w-iznajmljivanje-detalj: a Zatvoreno detail with the admin's closing note.
- [minor] w-iznajmljivanje-detalj: a Neplaćeno detail with the 'Evidentiraj uplatu' action.
- [major] w-kalendar: the week view.
- [minor] w-kalendar: Saturday and Sunday with no slots.
- [minor] w-kalendar: the 'no reservations in the selected period' message.
- [minor] w-kalendar: a Zatvoreno block or legend entry.
- [minor] w-prijave / w-prijava-detalj: a read-only view of an Obrađena report. Those rows have no link.
- [minor] w-zatvaranje: the error for a missing note or one outside 5–200 characters. No length hint is shown.
- [minor] w-uplata: poziv na broj that belongs to no rental.
- [minor] w-uplata: an already-paid rental, showing when and how it was paid.

Minor mismatches:

- w-iznajmljivanja (6/Pregled iznajmljivanja, pretp. 37): The Zatvoreno row (Stefan Marković, Projektor Epson EB-X51, 20. 11. 12:00 – 24. 11. 09:30) has no 'Prekoračenje' tag. The Završeno row of Ivana Ilić does have 'Prekoračenje 10 min'.
- w-kontrola-modal (ogr. 12, 6/Redovna kontrola opreme): Note help text: 'Do 200 znakova. Obavezna za održavanje i isključivanje.'

In wireframes but not in spec:

- w-oprema: extra columns 'Cena po satu', 'Sledeća kontrola' (including a 'Za 3 dana' tag) and 'Nove prijave' (count per item). The spec lists only name, type, status and the overdue-control marker.
- w-oprema-detalj: a 'Kontrola i trenutno stanje' panel with the current rental ('nema aktivnog'), upcoming reservations with dates, and the last return with a link to that rental. The spec does not describe these.
- w-iznajmljivanje-detalj: an 'Ugrožene rezervacije' panel naming the threatened user and slot ('Ivana Ilić · danas 17:00–19:00 … korisnica je dobila upozorenje i ponudu zamene'). Also a 'Kasni od rezervisanog kraja' stat and the poziv na broj shown for an active rental. The spec mentions poziv na broj only for završeno and zatvoreno.
- w-status, w-odluka, w-zatvaranje: the cancellation preview names the affected reservations (users and dates). The spec asks only for the count.
- w-kalendar: a separate 'ugrožena rezervacija' block style, and blocks that link to the rental detail. The spec describes the calendar as view-only and does not mention marking threatened reservations there.
- w-iznajmljivanja: a 'Stanje u 16:40' timestamp, the payment method in the list ('karticom', 'predračunom'), an age on unpaid rows ('Neplaćeno 6 dana'), an inline 'Evidentiraj' link, and a header button 'Evidentiraj uplatu'.
- w-prijave: 'Podneta iz' and 'Odluka' columns.
- w-prijava-detalj: the current equipment status and a 'Detalj opreme' button.
- w-uplata: a 'Pronađi' lookup button inside the modal.

## Spec issues (verified)

- [minor, ambiguity] pretp. 1, pretp. 2, pretp. 8, pretp. 21, pretp. 22, pretp. 27, pretp. 43, ogr. 12 (Datum uplate), 6/Detalji opreme i kalendar, 6/Redovna kontrola opreme: The spec never names a timezone. Pretp. 22 says every check uses "vreme servera", but Convex servers run in UTC. Every wall-clock rule assumes local time: 08:00-20:00, Monday to Friday, "danas i sutra", the 5th and 7th day after the end, "od danas do 30 dana unapred", a payment date not before the end date, and due dates for inspections. DST is also unstated. Belgrade changes clocks on a Sunday, so the slots are safe, but the claim in pretp. 21 that a weekend costs 60 hours is wrong on DST weekends (59 or 61 h). If an implementer takes "server time" literally as UTC, every slot moves by 1-2 h.
  - Suggestion: Add an explicit rule: store all instants as UTC milliseconds, and evaluate every calendar or wall-clock rule (working day, 08-20, day boundaries, N-day counts, payment date vs end date) in Europe/Belgrade with DST, through one shared helper module. Bill by elapsed absolute time, which makes DST irrelevant for amounts. The schema comment already assumes this, so put it in the spec as well.
- [minor, implementation-risk] pretp. 20, pretp. 36, 6/Aktivno iznajmljivanje i produženje, 6/Pregled iznajmljivanja, 6/Detalji opreme i kalendar, 6/Redovna kontrola opreme, 6/Prijava (veb): Many displayed states depend only on time passing. Examples: overdue flag and count, inspection due or due within 7 days, "Termini koji su u današnjem danu već počeli nisu slobodni", pickup possible from X, the admin counters (pretp. 36), and "ugrožava N rezervacija". Convex queries that call Date.now() are cached and do not re-run when time passes, so these views go stale until some unrelated write invalidates them. The admin counter "1 iznajmljivanje u prekoračenju" would not appear at the reserved end.
  - Suggestion: Make time-driven state explicit. Scheduled jobs set stored fields (e.g. rental.overdueSince, equipment.inspectionDueAt plus a daily job that flips isInspectionDue, reservation.lateWarning) so queries stay purely data-driven. Alternatively, pass a coarse 'now' bucket (e.g. the minute) from the client as a query argument where a display-only value is enough. Compute ticking durations and amounts on the client.
- [minor, implementation-risk] pretp. 47, pretp. 22, 6/Potvrda preuzimanja, 6/Vraćanje opreme, 6/Plaćanje: Pretp. 47 says that without a connection no action runs and the user is told so. The Convex client does the opposite by default: it queues mutations while disconnected and replays them on reconnect. A pickup or return pressed offline would then be recorded minutes or hours later at a later server time. The return case changes the amount, and the user may have been told the return was not recorded ("Vraćanje nije zabeleženo, obračun teče dalje").
  - Suggestion: On the client, gate every action on ConvexReactClient.connectionState() and show the no-connection message instead of calling the mutation. On the server, take a client 'requestedAt' argument for pickup, return, extension and payment-start, and reject the call when the server time is more than about 30 s past it, so a replayed queued call fails instead of recording a wrong time.
- [minor, ambiguity] pretp. 18, pretp. 23, 6/Vraćanje opreme, 6/Aktivno iznajmljivanje i produženje, 5/Tok 1 korak 11, m-vracanje-ok.dc.html: "broj započetih minuta" has three plausible readings. (a) ceil(elapsed ms / 60000). (b) The count of wall-clock minutes touched; 09:40:59 to 09:41:01 gives 2. (c) floor(end minute) - floor(start minute). Tok 1 gives 09:40 to 12:50 = 190 min. That matches (a) and (c), but (b) gives 191. Also open: (1) whether a return in the same minute or second is 0 or 1 minute; (2) the rounding mode for x.5 dinara (30 din/h x 1 min = 0.5; JS Math.round gives 1, banker's rounding gives 0), which decides whether the 0 din auto-Plaćeno case of pretp. 23 occurs; (3) the displayed duration ("3 h 10 min") must come from the same minute count. The live "Trenutni iznos" must equal what the user would pay now, yet the client ticks on the phone clock, which pretp. 22 distrusts.
  - Suggestion: Specify minutes = max(1, ceil((end - start) / 60000)) and amount = floor(price * minutes / 60 + 0.5), with integer math. Derive the displayed duration from the same minutes. Put this in one shared function used by backend, admin and mobile. For the live display, compute a server-time offset (return Date.now() from a query or mutation) and apply it on the client.
- [minor, gap] pretp. 10, pretp. 15, pretp. 37, pretp. 43, 6/Obaveštenja, 6/Vraćanje opreme, 6/Zatvaranje iznajmljivanja, 6/Rezervacija, m-rezervacija-ok.dc.html: "Preuzimanje je moguće" must arrive only once the equipment is actually free, and "oprema je vraćena" must reach endangered users. The spec names only some of the events that free equipment. Unlisted: early return; admin closure with status Dostupna (pretp. 37 discusses only the non-Dostupna case); the preceding unpicked reservation reaching its end as Isteklo or Otkazano; the preceding reservation being cancelled or swapped away during its slot; and a reservation created after its own window opened (e.g. booked at 10:15 for 11-12, although m-rezervacija-ok promises a notification). For a reservation created while the predecessor is already late, "ista upozorenja" leaves it open whether the warning is sent at creation.
  - Suggestion: Add one internal mutation, reevaluatePickupReadiness(equipmentId). Call it after every state change touching that equipment (return, closure, cancel, swap, expiry, status change, reservation create) and from the window-open job. It sends 'moguće', 'kasni' or 'vraćena' as appropriate, guarded by per-reservation idempotency fields (pickupReadyNotifiedAt, lateWarnedAt, returnedNotifiedAt). Specify that closure with Dostupna is treated like a return.
- [minor, gap] pretp. 24, pretp. 26, ogr. 14, 6/Plaćanje, 6/Evidencija uplate, Van opsega 4: The spec only prevents opening a card payment once the rental is already paid. A Stripe Checkout session opened before the admin records a predračun payment, or two sessions from two devices or taps, can both complete, and refunds are out of scope. The webhook handler has no defined behaviour for a completion on an already-paid rental. It might overwrite method and time, or mark the rental twice. Duplicate webhook deliveries are also possible.
  - Suggestion: Keep at most one open Checkout Session per rental: reuse it or expire the old one before creating a new one. Set expires_at to about 30 min. When the admin records a predračun payment, call stripe.checkout.sessions.expire on any open session. Process webhooks idempotently by event id. On completion for an already-paid rental, keep the first payment and insert a 'duplicate payment' record shown on the admin rental detail so it can be settled outside the system.
- [minor, implementation-risk] pretp. 24, 6/Plaćanje, m-stripe.dc.html, m-greska-placanje.dc.html, Van opsega 1: Stripe Checkout from Expo has several traps. (1) Stripe has a minimum charge, roughly 0.50 USD/EUR after conversion, about 55-60 din. Amounts between 1 din and that minimum (very common for short or cheap rentals) cannot be paid by card; the spec only handles 0 din. (2) Checkout shows card declines on the Stripe page and sends no webhook for them; the app only learns 'returned via cancel_url'. The separate "Kartica je odbijena" and "Plaćanje nije završeno" messages in m-greska-placanje therefore cannot be told apart. (3) success_url and cancel_url must come back into the Expo app (deep link or expo-web-browser auth session). (4) The webhook can arrive after the user returns, so a 'waiting for confirmation' state is needed. (5) The amount must be sent in para (RSD x 100). (6) The webhook needs signature verification in a Convex httpAction.
  - Suggestion: Check RSD support and the minimum amount in the test account. Below the minimum, offer only the predračun, and state that in the spec. Collapse decline and cancel into one message, or use PaymentIntents with an in-app sheet if both are truly required. Return through a Convex HTTP route or WebBrowser.openAuthSessionAsync. Show 'Čeka se potvrda' until the webhook flips the status. Verify webhooks with stripe.webhooks.constructEventAsync in an httpAction.
- [minor, implementation-risk] pretp. 25, 6/Plaćanje, m-predracun.dc.html, m-istorija-detalj.dc.html, w-iznajmljivanje-detalj.dc.html: The NBS IPS QR will be rejected by banking apps as drawn. (1) Field R needs an 18-digit account with valid mod-97 control digits; the example "000-0000000000000-00" fails. (2) Model 97 requires a reference whose first two digits are an ISO 7064 MOD 97-10 check; the sample "97 26-2026-1043" is invalid (the check for 20261043 is 79, not 26). The spec never defines the reference structure. (3) Mandatory fields the spec omits: SF (šifra plaćanja, e.g. 289 or 221), plus the K/V/C header. (4) Formatting and length limits: amount as "RSD950,00", N at most 70 chars, S at most 35 chars, UTF-8. The spec makes the fictitious account a deliberate choice, so it must still be checksum-valid or the demo of scanning in a bank app fails.
  - Suggestion: Specify the reference as model 97 with structure CC + YYYY + zero-padded sequence, where CC = 98 - (n*100 mod 97). Pick a fictitious account with a valid mod-97 control (still labelled 'primer'). Fix SF (e.g. 289) and the purpose text. Unit-test the payload builder, and check it once against the NBS IPS QR validator during development.
- [minor, implementation-risk] pretp. 43, ogr. 8, ogr. 13, 6/Obaveštenja, 6/Odjava: Push in Expo needs a development build: Expo Go on Android no longer supports remote push since SDK 53. Android needs FCM v1 credentials, and iOS needs a paid Apple developer account for APNs. The spec also leaves out push token lifecycle. Tokens are per device, may be several per user, must be removed on Odjava, and must be pruned when Expo receipts report DeviceNotRegistered. Without removal on logout, a shared or reused phone receives the previous user's rental notifications.
  - Suggestion: Add a pushTokens table (userId, token, platform, updatedAt). Register after login and permission grant, delete in the sign-out flow. Send through a Convex action calling the Expo push API, check receipts later, and drop dead tokens. Treat the in-app notifications table as the source of truth, with push as best-effort. Plan the dev-build and credentials work early.
- [minor, implementation-risk] pretp. 10, pretp. 11, pretp. 16, pretp. 21, pretp. 27, pretp. 30, pretp. 43, 6/Obaveštenja, 6/Aktivno iznajmljivanje i produženje: Many time-based jobs exist per item, and they must be cancelled or moved on cancel, swap, extension, early return, admin status change and closure. Examples: window open, reserved end, 1 h reminder, every 30 min overdue. Stale jobs that fire (a 1 h reminder for an already returned rental, or one at the old end after an extension) produce wrong notifications. Edge case: if pickup happens less than 1 h before the end, the 1 h reminder time has already passed.
  - Suggestion: Prefer a one-minute cron that scans indexed 'next due' fields (reservation.windowOpensAt, reservedEnd, rental.nextReminderAt) over per-item scheduler.runAt. Make every handler re-check current state and idempotency stamps before acting. If runAt is used, store the job ids on the document and cancel them in every mutation that changes the timing. Skip the 1 h reminder when it is already past at pickup.

## Spec issues (minor)

- [ambiguity] pretp. 43, pretp. 8, 6/Obaveštenja: "Za rezervaciju danas ili sutra upozorenje stiže odmah, a za kasniju kad počne vreme za preuzimanje". Two problems. "Sutra" can mean the next calendar day or the next working day. For a Monday 08:00-09:00 reservation the window opens Monday 08:00 (clamped, pretp. 8), so a predecessor overdue since Friday triggers the warning only at the moment pickup becomes possible, too late to plan anything. It is also unclear whether a reservation that becomes "sutra" while the predecessor is still late gets the warning on that day, which would need a daily job, or only at its window.
  - Suggestion: Define 'today or tomorrow' as the next working day in Europe/Belgrade (Friday counts Monday as tomorrow). Add a daily job at about 08:00 on working days that sends pending late warnings for reservations falling within today or the next working day.
- [ambiguity] ogr. 3, pretp. 8, pretp. 9, pretp. 21, 6/Potvrda preuzimanja, 6/Vraćanje opreme, 6/Obaveštenja: Interval boundaries are unstated. Open cases: whether pickup is allowed exactly at the reserved end ("najkasnije do rezervisanog kraja") while the expiry job fires at that same instant; whether a return at exactly 20:00:00 is allowed; whether the overdue notice "u trenutku rezervisanog kraja" is sent for a slot ending at 20:00, since reminders go "samo u radno vreme" and 20:00 is the edge. Most rentals end at 20:00 after extensions, so the last case is common.
  - Suggestion: Use half-open intervals everywhere: working hours [08:00, 20:00); pickup window [max(start-1h, 08:00), reservedEnd); expiry job runs at reservedEnd and wins ties. State that the overdue notice at reservedEnd is always sent, even at 20:00, while later 30-minute reminders are sent only inside [08:00, 20:00) on working days.
- [ambiguity] pretp. 27, 6/Obaveštenja, 6/Rezervacija, 6/Evidencija uplate, m-obavestenja.dc.html, w-iznajmljivanja.dc.html, m-greska-rezervacija.dc.html: The unpaid rules are timestamp-vs-calendar ambiguous. "neplaćeno duže od 7 dana od završetka" for a rental ended 27.11 at 11:05 strictly blocks after 4.12 at 11:05. The wireframe notification says "Od 4. 12. bez uplate nema novih rezervacija", which implies the calendar day. The admin list shows "6 dana" on 3.12, while the error sample on the same date already claims the debt is "starije od 7 dana". The time of day for the "petog dana" reminder is unstated (the wireframe shows 09:00), as is what happens when day 5 falls on a weekend. Also unstated: whether extension is blocked by such a debt. Pretp. 5 and 16 block extension only for lateness.
  - Suggestion: Decide: blockedFrom = start of day (endDate + 7) in Europe/Belgrade; reminder at 09:00 on endDate + 5, on any day. Store blockedFrom on the rental so the reservation check and UI are data-driven. State that unpaid debt blocks only new reservations, not pickup, swap or extension. Fix the wireframe error sample.
- [gap] pretp. 25, 6/Plaćanje, 6/Pregled iznajmljivanja, 6/Detalj iznajmljivanja, 6/Evidencija uplate, m-predracun.dc.html, w-iznajmljivanje-detalj.dc.html: The poziv na broj must be unique per rental, searchable by the admin, and stable across re-downloads. The spec does not say when it is assigned. The wireframes show it on an Aktivno rental and in the Stripe description (#1043), while the spec shows it only for Završeno/Zatvoreno. The spec also does not say how the sequential number behind it and "Predračun 1043/2026" is generated: Convex has no auto-increment, so a counter document is needed. Other open points: which issue date a re-downloaded PDF shows (first generation or today), and how the admin's search input is normalised (with or without "97", spaces, dashes).
  - Suggestion: Assign the sequence number and reference in the same mutation that creates the reservation, using a single counter document per year. Store issuedAt on first predračun generation and reuse it. Normalise search input by stripping non-digits and an optional leading 97.
- [implementation-risk] pretp. 25, 6/Plaćanje, m-predracun.dc.html: PDF generation: pdf-lib's standard fonts use WinAnsi, which lacks č, ć and đ (e.g. "Elektrotehnički", "Iznajmljivanje opreme" with user names). Without an embedded Unicode TTF, generation throws or drops characters. The spec does not say where the PDF is produced (Convex Node action plus file storage, or on the device with expo-print), nor that it must be byte-stable for "isti iznos i poziv na broj" on re-download. Sharing and saving needs expo-sharing / expo-file-system.
  - Suggestion: Generate the PDF in a Convex 'use node' action with pdf-lib, an embedded TTF (e.g. Noto Sans) and a QR library. Store it once per rental in file storage and serve the stored file on re-download. Or generate it on the device from server-provided fields. Pick one approach and add a diacritics test.
- [ambiguity] ogr. 2, pretp. 15, pretp. 16, pretp. 20, 6/Rezervacija, 6/Katalog opreme, 6/Detalji opreme i kalendar, 6/Kalendar rezervacija: The spec gives no per-state interval for the overlap check (ogr. 2), the catalog term filter ("slobodna u celom tom terminu") or the user calendar. From scattered text: a Rezervisano item blocks [start, end); an early pickup must not extend occupancy backwards; an early return frees the rest of the slot (pretp. 15); an overdue Aktivno rental does NOT block new reservations after its reserved end (6/Rezervacija only warns), but the admin calendar draws it to the current hour; an extension moves reservedEnd. Whether the catalog filter treats overdue equipment as free is not stated.
  - Suggestion: Define one occupancy function. reserved: [reservedStart, reservedEnd). active: [reservedStart, reservedEnd). completed/closed: [reservedStart, min(actualEnd, reservedEnd)). cancelled/expired: none. Use it for the overlap check, the catalog filter, the user calendar and extension. Overdue status only adds warnings. Query it with an index on (equipmentId, reservedStart) inside the mutation, so Convex OCC serialises concurrent bookings.
- [gap] pretp. 7, pretp. 5, 6/Moje rezervacije, otkazivanje i zamena primerka, 6/Potvrda preuzimanja, m-zamena.dc.html: For zamena primerka, "slobodan primerak istog tipa u istom terminu" is not defined beyond reservation overlap. The spec does not say whether candidates must exclude: equipment not in status Dostupna; equipment that is itself overdue or currently Aktivno with someone else (when the slot has already started); or the same equipment. It is also unclear whether swap is allowed for a reservation days away. A late-predecessor warning on a swapped reservation must be cleared and re-evaluated against the new equipment.
  - Suggestion: Candidates: same type, status Dostupna, a different equipmentId, no occupancy overlap in [start, end), and, if the window is already open, currently free under pretp. 10. Re-run reevaluatePickupReadiness for both the old and new equipment in the same mutation.
- [contradiction] ogr. 12, pretp. 35, 6/Prijave problema (veb), 6/Promena statusa opreme, w-odluka.dc.html, w-oprema-detalj.dc.html: A decision on a problem report writes the status change "sa prijavom kao razlogom", but ogr. 12 limits a status-change reason to 5-200 chars, while a report description is 10-300 chars (pretp. 35). The wireframes show a shortened, derived reason ("prijava: prijemnik gubi signal", "prijava problema: šum u prijemniku") with no rule for producing it.
  - Suggestion: Store statusHistory.reason as a generated string such as 'prijava problema #<id>: ' + description truncated to 200 chars, plus a reportId link. Or let the admin edit the prefilled reason under the 5-200 rule. State that the 200-char limit applies to admin-typed reasons only.
- [contradiction] ogr. 12, pretp. 39, pretp. 46, Main.dc.html, m-profil.dc.html, w-prijava-detalj.dc.html, w-iznajmljivanje-detalj.dc.html: The test account "marko.p" shown in Main, the profile and the admin report detail violates ogr. 12, which allows letters, digits and underscore only. Seed data built from the wireframes would fail registration validation. Also undefined: whether "slova" includes Serbian letters (č, ć, đ, š, ž); whether username and email uniqueness are case-insensitive; whether the phone may contain spaces (the wireframe shows "+381 63 555 0192" while ogr. 12 counts 9-15 digits).
  - Suggestion: Rename the seed user (e.g. marko_p). Define the username as ASCII [A-Za-z0-9_]{3,20}, compared case-insensitively by storing a lowercase key. Store emails lowercased. Strip spaces from phones before validating and saving.
- [contradiction] pretp. 10, pretp. 35, pretp. 43, pretp. 46, w-prijava-detalj.dc.html, w-prijave.dc.html, m-obavestenja.dc.html, m-rezervacije.dc.html, w-iznajmljivanja.dc.html, w-oprema-detalj.dc.html, w-odluka.dc.html: The Mikrofon Rode scenario in the wireframes breaks the spec's rules, and pretp. 46 requires seed data with examples. (1) A report "podneta iz rezervacije 09-11, pre preuzimanja" is dated Wed 2.12 09:12 for the Fri 4.12 reservation, outside the pickup window that pretp. 35 requires. (2) "Oprema kasni sa vraćanjem" arrives Wed 2.12 16:30 for a Friday reservation, but pretp. 43 sends it immediately only for today or tomorrow. (3) w-oprema-detalj shows no active rental and the last return on 1.12 at 15:40, so nobody is late. (4) The reservation is on "Mikrofon Rode (2)" in w-iznajmljivanja but on the original item in m-rezervacije and w-odluka. (5) The cancellation notice dated 29.11 cites maintenance, while the status history shows maintenance from 18.11 to 25.11.
  - Suggestion: Write the seed scenario from the rules, not from the wireframe text. For example, make Marko's report on 4.12 at 08:30 from the 09-11 reservation, and give the late predecessor an actually overdue active rental. Fix the wireframes when they are next touched.
- [gap] pretp. 17, pretp. 35, 6/Prijava problema, 6/Istorija iznajmljivanja, 3 (Korisnik): Problem reports have unhandled edges. A report from a reservation links to "poslednje prethodno iznajmljivanje", but the spec does not cover equipment never rented (no link), a predecessor still Aktivno (late, so the equipment is missing), or a last rental by the same user. Reports are allowed from "aktivnog ili završenog" rentals: it is unclear whether Zatvoreno counts, and whether reports from history have any time limit.
  - Suggestion: Make previousRentalId optional, pointing at the latest rental of that equipment with actualStart before now (any of Aktivno, Završeno, Zatvoreno). Allow reports from Zatvoreno too, with no time limit, or state a limit explicitly.
- [gap] pretp. 34, 6/Redovna kontrola opreme, 6/Prijave problema (veb), 6/Promena statusa opreme, w-kontrola.dc.html: Inspection and decision edge cases are unspecified. (1) For equipment held by an overdue user, "sistem kaže do kada je zauzeta" has no answer; the wireframe shows "Kod korisnika do 16:00" at 16:40. (2) Due-date arithmetic: the wireframes treat it as calendar dates, due on the deadline day (28.10 + 30 = 27.11, "kasni 6 dana" on 3.12). (3) A report decision equal to the current status (Na održavanju, decision na održavanje) may or may not write a history row. (4) Several Nova reports on the same equipment: deciding one leaves the others Nova.
  - Suggestion: Show 'kasni od <reservedEnd>' for overdue holders. Define dueDate = lastInspectionDate + period days in Belgrade calendar dates, due when today >= dueDate. Write status history only on an actual change, and still mark the report Obrađena. Leave the other reports Nova.
- [contradiction] pretp. 23, ogr. 14, 6/Zatvaranje iznajmljivanja, 6/Vraćanje opreme: 6/Zatvaranje says a closed rental "dobija status plaćanja Neplaćeno, kao i završeno", unconditionally, while pretp. 23 marks 0 din rentals Plaćeno at once. The 0 din case is still possible on closure (cheap equipment, picked up seconds before the end, closed right after). For automatic Plaćeno the spec also does not say what the history and detail show as "način i datum", or whether the "o uplati" notification is sent.
  - Suggestion: Apply pretp. 23 in one finalizeRental helper used by both return and closure. Record method 'none' with paidAt = end. Show 'bez iznosa' and send no payment notification.
- [implementation-risk] ogr. 5, ogr. 12, pretp. 14, pretp. 35, pretp. 47, 6/Vraćanje opreme, 6/Prijava problema: Photo handling: the server cannot verify that a photo came from the camera, so that rule is client-only. Modern phone photos are often over 5 MB or HEIC on iOS, which breaks ogr. 12 when validated server-side. Return and report photos are uploaded to Convex storage before the final mutation. A failed or abandoned return leaves orphaned files, and pretp. 47's "ništa se ne beleži napola" applies to the DB row, not the blobs.
  - Suggestion: Compress camera shots on the client to JPEG under 5 MB (expo-image-manipulator). Validate contentType and size server-side from storage metadata for every photo. Attach storageIds in the same mutation that completes the return or creates the report. Run a daily cron that deletes uploads not referenced after 24 h.
- [gap] pretp. 13, pretp. 29, 6/Potvrda preuzimanja, 6/Vraćanje opreme, 6/Detalj opreme i istorija statusa, 6/Dodavanje opreme: The content of the QR codes is undefined: the device sticker (generated on add, reprintable) and the fixed place code in the seed. The backend must match a scanned string to the equipment and distinguish "kod sa drugog uređaja" from "sistem ga ne prepoznaje" (separate messages in 6/Potvrda preuzimanja). It also must not accept the place code as a device code or the reverse.
  - Suggestion: Use typed payloads such as 'bumerang:eq:<stable random code>' and 'bumerang:place:<code>', stored on equipment and in a settings or seed document. Do not encode raw Convex ids. Unknown prefix or code returns 'ne prepoznaje'; a valid equipment code for other equipment returns 'pripada drugom uređaju'.
- [implementation-risk] ogr. 2, pretp. 37, 6/Rezervacija, 6/Moje rezervacije, otkazivanje i zamena primerka, 6/Potvrda preuzimanja, 6/Zatvaranje iznajmljivanja, 6/Promena statusa opreme: Concurrent actions besides double booking are not specified: a user returning while the admin closes the rental; a pickup at the same instant as the expiry job, or as an admin status change that cancels the reservation; a swap racing a new booking on the target. Convex mutations serialise these only if each action is a single mutation that reads the same index ranges. The spec defines the loser's message only for double booking and swap.
  - Suggestion: Implement each action as one mutation that re-reads state, and have it fail with typed errors. Add messages such as 'Iznajmljivanje je u međuvremenu zatvorio administrator' and 'Rezervacija je u međuvremenu otkazana ili je istekla'. Always check the reservation state (not only the time) at pickup.
- [ambiguity] pretp. 2, pretp. 5, 6/Detalji opreme i kalendar, 6/Katalog opreme, 6/Moje rezervacije, otkazivanje i zamena primerka, m-rezervacije.dc.html: Two minor counting rules. (1) The 30-day horizon: pretp. 2 limits the start to 30 days ahead (reading as a timestamp, now + 30x24h), while 6/Detalji says days "od danas do 30 dana unapred" (a calendar date). These differ for late hours on day 30. (2) The limit of 5 "predstojećih" reservations: 6/Moje rezervacije equates it with state Rezervisano, which includes reservations whose slot is already running but not picked up. That is probably intended, but should be explicit for the check.
  - Suggestion: Use the date-based rule: date <= today(Belgrade) + 30. Count the limit as reservations with state = reserved, using an index on (userId, state).

## Scheduled jobs

- Pickup-window open for each Rezervisano reservation at max(reservedStart - 1h, 08:00 Europe/Belgrade). If the equipment is free, send 'Preuzimanje je moguće'. If a predecessor is late, send the 'Oprema kasni' warning instead (pretp. 43). If a running slot holds the equipment, defer until it is freed.
- Reservation end for still-Rezervisano reservations at reservedEnd: transition to Isteklo or Otkazano (reason not_returned) per pretp. 10/11, notify the user, and re-evaluate the next reservations on that equipment.
- Pre-end reminder for Aktivno rentals at reservedEnd - 1h, with an extension offer when extension is possible. Reschedule on extension; skip if returned, closed, or picked up later than that time.
- Overdue start at reservedEnd for Aktivno rentals: store an overdue flag (for reactive admin counters and badges), notify the holder, and immediately warn endangered reservations dated today or the next working day.
- Overdue reminders every 30 minutes after reservedEnd, only on working days 08:00-20:00 Belgrade, with lateness and current amount, until return or admin closure.
- Daily job at about 08:00 on working days: send pending late-predecessor warnings for reservations that have now become today or tomorrow, if 'sutra' is interpreted that way (pretp. 43).
- Unpaid reminder on the 5th day after the end of Završeno/Zatvoreno unpaid rentals (e.g. 09:00 Belgrade) (pretp. 27).
- Unpaid block at end + 7 days: set a stored 'blocked from' flag or timestamp so the reservation check and UI stay reactive (pretp. 27).
- Daily inspection recompute (00:00 Belgrade): set 'kontrola dospela' and 'dospeva u narednih 7 dana' flags for admin counters and lists (pretp. 33, 36), since Date.now() in Convex queries is not reactive.
- Stripe reconciliation and cleanup: expire stale open Checkout Sessions and poll for completed sessions whose webhook was missed.
- Expo push receipt check about 15 minutes after sending, to prune DeviceNotRegistered tokens.
- Daily cleanup of orphaned file-storage uploads (return or report photos never attached to a completed mutation).

## Integrations

- Stripe Checkout in test mode: Checkout Session creation from a Convex action, webhook (checkout.session.completed) to a Convex httpAction with signature verification, and sessions.expire for duplicate-payment prevention.
- Expo Push Notification Service (exp.host push API) on top of FCM v1 (Android) and APNs (iOS); expo-notifications on the client; requires a development build.
- NBS IPS QR code standard (payload format K/V/C/R/N/I/SF/S/RO with mod-97 checks); optionally the NBS IPS QR validator for development verification.
- PDF generation (pdf-lib with an embedded Unicode font in a Convex Node action, or expo-print on device), plus expo-sharing / expo-file-system for save and share.
- QR code generation library (equipment stickers, the fixed place code, the IPS QR image in the predračun).
- Device camera via expo-camera for QR scanning and photo capture; expo-image-picker for gallery photos in problem reports; expo-image-manipulator for compression to JPEG under 5 MB.
- Convex File Storage (equipment photos, return and report photos, generated PDFs).
- Convex Auth with the username/password method (already set up in packages/backend/convex/auth.ts).
- Deep linking / expo-web-browser for returning from the Stripe hosted page into the mobile app.

## Code status

- mobile **done** 1. Registracija: Backend: `users.register` (packages/backend/convex/users.ts) checks first and last name, phone, faculty email domain, username format, that the email (index `by_email`, normalized to lowercase) and the username (`components.authUsername.public.getUserIdByUsername`, case-insensitive) are free, and password length. It returns per-field errors and creates the account in a nested `internal.users.createUserAccount` so a refused password rolls everything back. Shared rules are in packages/backend/convex/lib/validation.ts. UI: apps/mobile/src/app/(auth)/registracija.tsx with zod schema apps/mobile/src/features/auth/schemas.ts, which reuses the backend rules and adds the client-side 'Lozinke se ne poklapaju.' check. On success it calls router.dismissTo('/prijava') with an 'Nalog je kreiran.' alert, and entered values stay on error. Covered by 11 tests in packages/backend/convex/users.test.ts. Differences from the wireframe: the button says 'Registruj se' (wireframe: 'Napravi nalog'), labels are 'Telefon'/'Email' (wireframe: 'Kontakt telefon'/'Fakultetski email'), and an extra 'too common password' rule exists.
- mobile **partial** 2. Prijava: Sign-in and role logic are complete. apps/mobile/src/app/(auth)/prijava.tsx uses `useSignInWithUsernamePassword(api.auth)` and maps USER_NOT_FOUND, INVALID_CREDENTIALS and every other error to one message, 'Pogrešno korisničko ime ili lozinka.'. The role is checked only after a successful sign-in: `useSession()` in src/features/auth/session.ts returns `wrongRole` for an admin, and the screen then calls signOut() and shows the admin message. Root guards are `Stack.Protected` in src/app/_layout.tsx. Gap: on success the app opens src/app/(app)/index.tsx, which is still the Expo template ('Welcome to Expo'), not the Katalog (6/Prijava: 'sistem otvara katalog opreme').
- mobile **done** 3. Odjava: apps/mobile/src/app/(app)/profil.tsx has an 'Odjavi se' button that calls `useAuthActions().signOut()`. The `Stack.Protected` guard in src/app/_layout.tsx then shows the (auth) group with Prijava. Tokens are kept in SecureStore (src/features/auth/token-storage.ts).
- mobile **missing** 4. Izmena profila: profil.tsx only displays username, email and phone read-only (its comment says 'Editing the profile and changing the password come later'). There is no backend mutation to update firstName, lastName, phone or email. The validators that would be reused already exist in lib/validation.ts (`requiredError`, `phoneError`, `userEmailError`, `normalizeEmail`).
- mobile **partial** 5. Promena lozinke: Backend only: packages/backend/convex/auth.ts exports `changePassword` from `setupUsernamePassword(...)`. It verifies the current password but enforces a 10-character minimum, which conflicts with pretp. 41 (see conflicts). No mobile screen exists (wireframe m-lozinka.dc.html).
- mobile **missing** 6. Katalog opreme: Schema only: table `equipment` with `by_status`, `by_type_and_status` and the `search_name` search index (filterFields status, type) in packages/backend/convex/schema.ts. No queries, no screen, and no 'Katalog' tab (src/components/app-tabs.tsx has only 'Početna' and 'Profil'; the wireframe tab bar is Katalog / Rezervacije / Aktivno / Obaveštenja / Profil).
- mobile **missing** 7. Detalji opreme i kalendar: Schema only: `rentals.by_equipment_and_reservedStart` supports the per-equipment calendar. No functions, no screen, and no Europe/Belgrade time helper (the schema comment says the 08:00-20:00 rules 'live in functions', but none exist).
- mobile **missing** 8. Rezervacija: Schema only: `rentals` (state 'reserved', reservedStart, reservedEnd, pricePerHour, referenceNumber) and index `by_user_and_state_and_reservedStart` for the 5-reservation limit, plus `by_user_and_paymentStatus_and_actualEnd` for the 7-day unpaid block. No mutation and no reference-number generator.
- mobile **missing** 9. Moje rezervacije, otkazivanje i zamena primerka: Schema only: `cancelReason` ('user' | 'equipment_withdrawn' | 'not_returned') and the comment on `rentals.equipmentId` saying it changes on swap. No functions or screens.
- mobile **missing** 10. Potvrda preuzimanja: Schema only: `equipment.qrCode` with index `by_qrCode`, `rentals.actualStart`. No camera/QR dependency in apps/mobile/package.json (no expo-camera), and no functions.
- mobile **missing** 11. Aktivno iznajmljivanje i produženje: Schema only: `rentals.reservedEnd` (extension moves it) and index `by_state_and_reservedEnd` for finding overdue rentals. No amount helper (pretp. 18 formula), no functions, no screen.
- mobile **missing** 12. Vraćanje opreme: Schema only: `rentals.returnPhotoIds: v.optional(v.array(v.id('_storage')))`, `rentals.amount`, and table `pickupPoints` (name, qrCode, `by_qrCode`). No file upload (`ctx.storage.generateUploadUrl`) anywhere, no camera dependency, no functions.
- mobile **missing** 13. Plaćanje: Schema only: `paymentStatus`, `paymentMethod` ('card' | 'invoice' | 'none'), `paidAt`, `stripeCheckoutSessionId` (+ index), `referenceNumber` (+ index). There is no Stripe SDK, no http.ts webhook, no PDF or NBS IPS QR generation, and no expo-web-browser use for checkout (the package is installed but unused).
- mobile **missing** 14. Istorija iznajmljivanja: Schema only: `by_user_and_state_and_reservedStart`. No query or screen.
- mobile **missing** 15. Obaveštenja: Schema only: `notifications` (12 types in `notificationTypeValidator`, `readAt`, indexes `by_user` and `by_user_and_readAt`) and `pushTokens` (`by_user`, `by_token`). No crons.ts, no scheduler use, no expo-notifications dependency, no Expo push sender.
- mobile **missing** 16. Prijava problema: Schema only: `problemReports` (rentalId, previousRentalId, description, photoId, status, decision) with indexes `by_status`, `by_equipment`, `by_rental` and `by_previousRental`. No functions, no screen, and no expo-image-picker or expo-camera.
- web **partial** 1. Prijava: Sign-in and role logic are complete. apps/admin/components/login-form.tsx maps USER_NOT_FOUND, INVALID_CREDENTIALS and the password-format errors to 'Pogrešno korisničko ime ili lozinka.'. After a successful sign-in, the server action `getSignedInRole()` (app/prijava/actions.ts) reads the role and a 'user' account is signed out with 'Ovaj nalog se koristi u mobilnoj aplikaciji.'. Also: app/(admin)/layout.tsx redirects a non-admin, proxy.ts redirects a signed-out visitor, the sign-in route allows only `api.auth.signInWithUsernamePassword` (lib/serverAuth.ts), and the zod messages 'Unesi korisničko ime.' / 'Unesi lozinku.' match the wireframes. Gap: the landing page app/(admin)/page.tsx is a placeholder ('Pregled opreme' heading only) without the three counters (new reports, overdue rentals, inspections due) from 6/Prijava (web) and pretp. 36.
- web **done** 2. Odjava: apps/admin/components/sign-out-button.tsx calls `useAuthActions().signOut()` and then router.replace('/prijava'). The /auth/signout route (app/auth/signout/route.ts) clears the httpOnly cookies. The button is in the header of app/(admin)/layout.tsx.
- web **missing** 3. Izmena profila: No /profil route and no update mutation. The header only shows the display name. `emailFormatError` (any-domain email for the admin, pretp. 38) exists in lib/validation.ts but is unused.
- web **partial** 4. Promena lozinke: Backend only: `api.auth.changePassword` is exported (packages/backend/convex/auth.ts) with a 10-character minimum, which conflicts with pretp. 41. There is no UI (wireframe w-profil.dc.html).
- web **missing** 5. Pregled opreme: app/(admin)/page.tsx has only a heading. The schema has `equipment` with `search_name` (filters status, type) and `by_status_and_inspectionDueAt` for the 'kontrola dospela' badge. `requireAdmin` (packages/backend/convex/lib/auth.ts) exists but no admin function uses it yet.
- web **missing** 6. Detalj opreme i istorija statusa: Schema only: `equipmentStatusChanges` (fromStatus optional for the first row, toStatus, reason, adminId, problemReportId, inspectionId, `by_equipment`), `inspections` (`by_equipment`), `problemReports.by_equipment`. No QR image generation or printing.
- web **missing** 7. Dodavanje opreme: Schema only: `equipment` (name, type, description, pricePerHour, inspectionPeriodDays, photoId, status, qrCode, lastInspectionAt, inspectionDueAt). No mutation, no upload flow, no QR generator.
- web **missing** 8. Izmena opreme: No mutation or page. `inspectionDueAt` must be recomputed when `inspectionPeriodDays` changes (6/Izmena opreme).
- web **missing** 9. Promena statusa opreme: Schema only: `equipmentStatusChanges` and `cancelReason: 'equipment_withdrawn'`. No mutation that cancels reservations, notifies users, or writes the 'ok' inspection when the status returns to available (pretp. 30, 32, 34).
- web **missing** 10. Redovna kontrola opreme: Schema only: `inspections` (outcome 'ok' | 'maintenance' | 'excluded', note, adminId) and index `equipment.by_status_and_inspectionDueAt`. No functions or page.
- web **missing** 11. Pregled iznajmljivanja: Schema only: `rentals` indexes `by_referenceNumber`, `by_state_and_reservedEnd`, `by_paymentStatus_and_actualEnd`. There is no way to filter or search by user: the username lives only in the authUsername component, and `users` has no search index.
- web **missing** 12. Detalj iznajmljivanja: Schema has the needed fields (returnPhotoIds, closeNote, closedBy, paymentMethod, paidAt, paymentRecordedBy, `problemReports.by_rental` and `by_previousRental`). No query or page.
- web **missing** 13. Kalendar rezervacija: Schema only: `rentals.by_reservedStart` and `by_equipment_and_reservedStart`. No query or page.
- web **missing** 14. Prijave problema: Schema only: `problemReports` (status 'new' | 'processed', decision, processedBy, processedAt, `by_status`). No functions or pages.
- web **missing** 15. Zatvaranje iznajmljivanja: Schema only: rentals state 'closed', `closeNote`, `closedBy`, notification type 'rental_closed'. No mutation or page.
- web **missing** 16. Evidencija uplate: Schema only: `paymentMethod: 'invoice'`, `paidAt`, `paymentRecordedBy`, `by_referenceNumber`, notification type 'payment_received'. No mutation or page.

## Code vs spec conflicts

- [major] packages/backend/convex/auth.ts (pretp. 41, 6/Promena lozinke (mobile and web)): The exported `changePassword` comes from `setupUsernamePassword` in @convex-dev/auth 2.1.0. It validates the new password with `DEFAULT_MIN_PASSWORD_LENGTH`, which node_modules/@convex-dev/auth/dist/lib/password.js sets to 10 ('export const DEFAULT_MIN_PASSWORD_LENGTH = 10;'). The library notes 'Today all methods enforce 10' and has no option to change it. Registration and seed set passwords through `components.authPassword.public._internal_dangerous_setPassword` with `minimumLength: MIN_PASSWORD_LENGTH` (8, lib/validation.ts), so sign-up accepts 8 characters. The result: a user can register with an 8-character password but cannot change it to another 8- or 9-character one (PASSWORD_TOO_SHORT, minimumLength 10), although the spec and the wireframes ('Najmanje 8 znakova' in m-lozinka and w-profil) say 8. The endpoint is public now even though no UI uses it.
  - Suggestion: Stop exporting the library `changePassword`. Write your own `users.changePassword` mutation that (1) gets the user id with getAuthUserId, (2) checks the new password with `passwordError` and the confirmation, (3) verifies the current password with `ctx.runMutation(components.authPassword.public.verifyPassword, { userId, password: currentPassword })` and maps any failure to 'Trenutna lozinka nije tačna.' (keep RATE_LIMITED), and (4) sets the new password with the existing `setAccountPassword(ctx, userId, newPassword)` from lib/accounts.ts, which already passes minimumLength 8. Add convex-test cases for 8 characters accepted, 7 rejected, and a wrong current password.
- [minor] packages/backend/convex/lib/accounts.ts (pretp. 41, 6/Registracija (error list)): Registration and changePassword also reject passwords on the library's common-password list (`validateNewPassword` → `isCommonPassword`, for example '12345678' gives PASSWORD_TOO_COMMON, mapped to 'Ova lozinka je previše česta. Izaberite drugu.' in users.ts). Registration also rejects leading or trailing spaces ('Lozinka ne sme da počinje ni da se završava razmakom.') and passwords longer than 100 characters. The spec lists only 'kratka lozinka i različite lozinke' as password errors.
  - Suggestion: Keep the rules (the common-password check cannot be turned off in `_internal_dangerous_setPassword` anyway), but record them as an addition to pretp. 41 in the document so the spec and the code agree. Make sure seed and demo passwords are not on the list ('lozinka123' and 'admin12345' pass).
- [minor] node_modules/@convex-dev/auth/dist/methods/username-password/server.js (6/Prijava (mobile and web): same message for an unknown account and a wrong password): Both UIs show the same message: apps/mobile/src/app/(auth)/prijava.tsx maps everything except RATE_LIMITED and OTHER_ERROR to 'Pogrešno korisničko ime ili lozinka.', and apps/admin/components/login-form.tsx maps USER_NOT_FOUND, INVALID_CREDENTIALS and the format errors the same way. The backend `signInWithUsernamePassword`, however, returns `{ error: 'USER_NOT_FOUND' }` for an unknown username and `INVALID_CREDENTIALS` for a wrong password, so anyone calling the public API can tell them apart. The rate limit also applies only to existing accounts. The role is correctly checked only after the credentials are right in both apps (mobile: `useSession` → `wrongRole` → signOut, web: `getSignedInRole` → signOut).
  - Suggestion: This is acceptable for the project: registration has to reveal 'Korisničko ime je zauzeto.' anyway (6/Registracija), and the library comment says so. If you want the server to match the spec too, wrap sign-in in your own mutation that collapses the two errors. Otherwise just note in the document that the rule is enforced in the UI.
- [minor] packages/backend/convex/lib/validation.ts (ogr. 12 (korisničko ime: slova, cifre i donja crta)): `USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/` accepts ASCII letters only, so 'šime' is rejected (tested in users.test.ts). The spec says 'slova' without excluding Serbian Latin letters (č ć š đ ž). Length (3-20), digits and underscore match. Uniqueness is case-insensitive because the username component lowercases with `normalizeUsername` (tested: 'Marko_M' vs 'marko_m').
  - Suggestion: Either change ogr. 12 to say 'slova engleske abecede' (the code comment already gives the reason), or allow čćšđž in the pattern. The doc change is simpler.
- [minor] packages/backend/convex/lib/validation.ts (ogr. 12 (telefon 9-15 cifara, opcioni +)): `normalizePhone` drops spaces, dashes, dots and parentheses before checking `/^\+?[0-9]{9,15}$/`, so '+381 (64) 123-4567' is accepted and stored as '+381641234567'. This is more lenient input than the spec states, though the stored value follows the rule.
  - Suggestion: Fine as a UX choice. Mention it in ogr. 12 or in the field description ('razmaci i crtice se ignorišu').
- [minor] packages/backend/convex/seed.ts (pretp. 38, pretp. 39, ogr. 12): `seed.createAdmin` does not validate or normalize the profile. Email, phone, firstName and lastName are optional and unchecked, the email is not lowercased with `normalizeEmail`, and there is no uniqueness check against `users.by_email`. The username only gets the component's own checks, not `usernameError`. So a seeded admin can break the email uniqueness rule (pretp. 39), the format rules (ogr. 12), or have no name. `users.register` checks all of these for Korisnik accounts.
  - Suggestion: In createAdmin, run `usernameError`, `requiredError` for the names, `emailFormatError` and `phoneError`, normalize the email and phone, and check `by_email` excluding the admin's own id. Reuse the same helper in the future profile-update mutation.
- [minor] packages/backend/convex/schema.ts (6/Registracija, 6/Izmena profila, ogr. 12 (ime i prezime obavezni)): Every profile field in `users` is `v.optional` (firstName, lastName, email, phone). The only path that inserts a bare row is the `users.createUser` callback, which inserts `{ role: 'user' }`, and it cannot be reached because sign-up is not exported. Also, `users` has no username: it lives only in the authUsername component, so every list that shows or filters by username (Pregled iznajmljivanja 'filter po korisniku', Kalendar, Prijave problema) needs a component call per row and cannot search.
  - Suggestion: Make firstName, lastName, email and phone required, and validate them in createAdmin. Also store `username` in `users`: it never changes (pretp. 39), so there is nothing to keep in sync. Add an index or a search index for admin filters. Changing the schema now is cheap because there is no production data.
- [minor] packages/backend/convex/schema.ts (pretp. 25 (poziv na broj, model 97, jedinstven), pretp. 43 (podsetnici), ogr. 9): The task assumed the schema has nothing yet for equipment and rentals, but schema.ts already defines every domain table: equipment, equipmentStatusChanges, inspections, rentals, problemReports, notifications, pushTokens, pickupPoints. Missing pieces: (a) nothing to generate a unique, increasing reference number. The wireframe shows '97 26-2026-1043', and model 97 needs ISO 7064 MOD 97-10 control digits, so a counter table or similar is needed. (b) nothing to track scheduled reminders or notifications already sent (pickup available, 1 h before end, overdue every 30 min, day-5 payment reminder), so they cannot be cancelled when a rental is extended, returned or cancelled, or kept from being sent twice. (c) `equipmentStatusChanges` has no link to the rental whose closing changed the status (pretp. 37).
  - Suggestion: Add a `counters` table (or a single-row sequence) for rental numbers, and a `lib/reference.ts` helper that builds the 97 reference with its control digits. Add optional `scheduled` job ids or sent-flags on `rentals`, or use one cron that scans `by_state_and_reservedEnd` and stores what it already sent. Add an optional `rentalId` to `equipmentStatusChanges`.
- [minor] apps/mobile/src/app/(auth)/prijava.tsx (Wireframes m-greska-prijava.dc.html, m-prijava.dc.html; pretp. 42): Mobile UI strings differ from the wireframes. The wireframes use the informal 'ti' form ('Nemaš nalog? Registruj se', 'Unesi korisničko ime.', 'Proveri podatke i pokušaj ponovo.'); the code uses the formal form ('Nemate nalog? Registrujte se', 'Unesite korisničko ime.' in features/auth/schemas.ts). The admin-account message is 'Ovaj nalog je administratorski i koristi se u veb aplikaciji, ne u mobilnoj.' instead of 'Ovaj nalog se koristi u veb aplikaciji.'. The offline message is 'Prijava trenutno nije moguća. Proverite internet vezu...' instead of 'Nema veze sa serverom. Akcija nije izvršena.' (pretp. 47). The web app follows the 'ti' form ('Unesi', 'Pokušaj ponovo'), and backend messages use the formal form ('Unesite ime.'). The two apps are therefore inconsistent.
  - Suggestion: Pick one form (the wireframes use 'ti') and apply it to lib/validation.ts messages, the mobile screens and the web app. Use the exact wireframe strings for the wrong-app and offline messages.
- [minor] docs/Bumerang — wireframes/m-profil.dc.html (ogr. 12, pretp. 16): The wireframes contradict the spec in two places. (1) The demo Korisnik username 'marko.p' (m-profil, and 'Test nalog: marko.p / lozinka123' in Main.dc.html) contains a dot, which ogr. 12 forbids and `usernameError` rejects, so this account cannot be seeded. (2) m-prekoracenje.dc.html shows a 'Produži' button in the overdue state, but pretp. 16 says extension is not possible while overdue (if it is meant to be disabled, the wireframe does not show that). Also, README.md and CLAUDE.md still call apps/mobile 'planned'/'planirana', although it exists.
  - Suggestion: Use 'marko_p' in the seed data and the wireframes. Hide or disable 'Produži' in the overdue state. Update README.md and CLAUDE.md.

## Infrastructure

- Testing: packages/backend has vitest 5 + convex-test 0.0.76 + @edge-runtime/vm (`bun --filter @bumerang/backend test`). vitest.config.mts sets up the edge-runtime environment and a `.wasm` loader for password-hash-wasm, and inlines @convex-dev/auth. The test helpers `registerCore`, `registerPassword` and `registerUsername` from `@convex-dev/auth/test` plus `sessionIdentity(tokens)` give authenticated calls. There is one test file, packages/backend/convex/users.test.ts (createAdmin and register, about 11 cases). apps/admin and apps/mobile have no tests and no e2e. The root `typecheck` and `lint` scripts run per workspace.
- Shared validation: packages/backend/convex/lib/validation.ts is plain TypeScript with no Convex imports and is imported directly by the mobile zod schemas (apps/mobile/src/features/auth/schemas.ts). The admin app has its own zod login schema (apps/admin/lib/validation/auth.ts) and does not use the shared rules yet. Use this pattern for all future forms, including the ogr. 12 rules for price, inspection period, reason and note lengths, and photo type and size.
- Auth helpers: `requireAdmin(ctx)` (convex/lib/auth.ts) exists but nothing uses it yet. There is no matching `requireUser(ctx)` for Korisnik functions. Account creation goes through `createPasswordAccount` and `setAccountPassword` in convex/lib/accounts.ts. The latter is the right tool for an 8-character changePassword.
- Seed data: only `internal.seed.createAdmin` exists (an internal mutation, run with `npx convex run seed:createAdmin`). Pretp. 46 also requires equipment, the pickup point with its permanent QR code (`pickupPoints`), sample rentals in every state, and problem reports. Equipment needs `photoId: v.id('_storage')`, so the seed needs an action that stores sample images (`ctx.storage.store`) before inserting rows. Idempotent seed and reset functions would help the demo and the tests.
- Env: root .env.local holds HEROUI_AUTH_TOKEN (for the HeroUI Pro postinstall). packages/backend/.env.local is written by `convex dev`. apps/admin/.env.local holds NEXT_PUBLIC_CONVEX_URL and NEXT_PUBLIC_CONVEX_SITE_URL. apps/mobile/.env.local holds EXPO_PUBLIC_CONVEX_URL and EXPO_PUBLIC_CONVEX_SITE_URL. All four files exist locally and each has a .env.example. Convex Auth v2 needs no JWT env vars. Still to add on the Convex deployment: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET (test mode), and optionally an EXPO_ACCESS_TOKEN for push.
- File storage: not used anywhere yet (no `generateUploadUrl`, `ctx.storage.getUrl` or storage deletes). It is needed for equipment photos (admin, JPG/PNG up to 5 MB, ogr. 12), 1-3 return photos (camera only, pretp. 14), problem report photos, and possibly the generated PDF invoices. Size and type should be checked server-side through `ctx.db.system.get('_storage', id)` metadata.
- Scheduling: there is no convex/crons.ts and no `ctx.scheduler` use. Required jobs: expire or cancel ('not_returned') reservations at reservedEnd (pretp. 10, 11), 'pickup possible' at start minus 1 h but not before 08:00 and only once the equipment is free (pretp. 43), the 1-h-before-end reminder, overdue reminders every 30 min during working hours only (pretp. 21), predecessor-late warnings, and the day-5 payment reminder (pretp. 27). There is no Europe/Belgrade date/time helper yet for the working-day, 08-20 and 30-day rules (pretp. 1, 2, 21, 22). Write one pure, unit-tested module before Rezervacija.
- Push: the schema has `pushTokens`, but the mobile app has no expo-notifications dependency, no permission or token registration, and the backend has no action that sends through the Expo push API. In-app notifications (`notifications` table) can be built first, and push added later as a side effect of the same insert helper.
- Camera and QR on mobile: none of expo-camera (QR scanning for pickup and return), expo-image-picker (gallery for problem reports on rentals) or expo-image-manipulator is installed. Remember AGENTS.md: install with `bunx expo install` and use a development build, not Expo Go, for native modules. QR generation for equipment stickers and printing on the admin side also needs a library (e.g. `qrcode`). No http.ts exists yet.
- Stripe: no stripe dependency, no convex/http.ts webhook route, and no 'use node' action creating Checkout Sessions. The schema is ready (`stripeCheckoutSessionId` + index, `paymentMethod 'card'`). Mobile would open the Checkout URL with expo-web-browser (installed, unused) and return through the 'bumerang' scheme set in app.json.
- PDF pre-invoice: no PDF library and no NBS IPS QR payload builder (format 'K:PR|V:01|C:1|R:...|N:...|I:RSD...|SF:...|S:...|RO:97...'). A 'use node' action (e.g. pdf-lib + qrcode) storing the file in _storage, or generating it on the client, is still to decide. The fictional recipient account and the reference number with model 97 control digits are also needed (pretp. 25).
- Mobile app scaffold leftovers: src/app/(app)/index.tsx is the Expo 'Welcome to Expo' screen. app-tabs.web.tsx still says 'Expo Starter'. The animated-icon, hint-row, web-badge, external-link and ui/collapsible components, scripts/reset-project.js, and the Expo template images and icons (app.json icon, splash, adaptive icon) should be replaced with Bumerang screens and tabs (Katalog, Rezervacije, Aktivno, Obaveštenja, Profil) as in the wireframes.
- Admin app: Next.js 16 with Cache Components (`instant = false` on auth routes), HeroUI v3 + HeroUI Pro, react-hook-form + zod, Convex Auth SSR (cookies through /auth/signin|refresh|signout, proxy.ts guard, server `getViewer()`). There is still no navigation shell: the wireframes have a sidebar with Oprema, Kontrola opreme, Prijave problema, Iznajmljivanja and Kalendar rezervacija, with counters. No admin query uses `requireAdmin` yet. The proxy matcher regex uses a single backslash in the string ('.*\.(?:svg|png...)' written as "\."), so the dot matches any character. This is harmless because the layout checks the role again, but `\\.` is the intended form.
- Git: the only working-tree change is packages/backend/convex/_generated/api.d.ts, and it is line endings only (LF to CRLF, no content diff). It could be normalized with a .gitattributes rule (e.g. `* text=auto eol=lf`) so generated files stop showing as modified on Windows.
