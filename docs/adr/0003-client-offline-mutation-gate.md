# Client-side offline mutation gate

Status: accepted

Every client mutation in `@bumerang/admin` (`apps/admin/lib/connection-gate.ts`) and `@bumerang/mobile` (`apps/mobile/src/lib/connection-gate.ts`) is invoked through `useGuardedMutation` instead of Convex's raw `useMutation` (the one exception is `notifications.markRead`, see Consequences), and mobile sign-in checks `isClientConnected` before calling `signIn`. Before calling Convex, the wrapper synchronously checks `ConvexReactClient.connectionState().isWebSocketConnected` (plus `navigator.onLine` on web, guarded by `Platform.OS === 'web'` in mobile); if disconnected, it throws `OfflineMutationError` (`"Nema veze sa serverom. Akcija nije izvršena."`) without enqueueing the mutation, while `AdminShell` (web admin) and `OfflineBanner` (mobile root layout) display a persistent warning banner.

## Considered options

- **Rely on Convex's default offline mutation queue:** Rejected because requirement pretp. 47 prohibits silently queuing write operations while disconnected so users and administrators never trigger delayed state changes after connectivity returns.

## Consequences

- New client mutations in `@bumerang/admin` and `@bumerang/mobile` (including S3 `reservations.create`, `reservations.cancel`, and `reservations.swapEquipment`) must use `useGuardedMutation` rather than calling `useMutation` directly.
- Forms preserve user input on `OfflineMutationError` and surface the exact Serbian message in an alert banner.
- `notifications.markRead` (`apps/mobile/src/features/notifications/use-mark-notification-read.ts`) is the sole raw `useMutation`: Convex queues it offline on purpose (it only marks a notification read, never changes rental state), and the hook applies an optimistic read state.
- S5 mutations (`rentals.pickup`, `verifyReturnPlace`, `completeReturn`, `extend`, `reportProblem`, `generatePhotoUploadUrl`, `clock.now`) use `useGuardedMutation`; photo upload checks `isClientConnected` before each file and treats a network failure as offline, so a return is never half-recorded.
- S6 `adminRentalClose.close` uses `useGuardedMutation`; on `OfflineMutationError` the W15 modal keeps the note and the chosen status.
- S7 mutations (`equipment.changeStatus`, `inspections.record`, `problemReports.decide`, and mobile `rentals.reportProblem` from reservations and history) go through `useGuardedMutation` and preserve form input on `OfflineMutationError`.
