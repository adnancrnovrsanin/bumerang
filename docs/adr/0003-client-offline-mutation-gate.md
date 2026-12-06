# Client-side offline mutation gate

Status: accepted

Every client mutation in `@bumerang/admin` is invoked through `useGuardedMutation` (`apps/admin/lib/connection-gate.ts`) instead of Convex's raw `useMutation`. Before calling Convex, the wrapper synchronously checks both `navigator.onLine` and `ConvexReactClient.connectionState().isWebSocketConnected`; if disconnected, it throws `OfflineMutationError` (`"Nema veze sa serverom. Akcija nije izvršena."`) without enqueueing the mutation, while `AdminShell` displays a persistent warning banner.

## Considered options

- **Rely on Convex's default offline mutation queue:** Rejected because requirement pretp. 47 prohibits silently queuing write operations while disconnected so administrators never trigger delayed state changes after connectivity returns.

## Consequences

- New client mutations in `@bumerang/admin` (and future `@bumerang/mobile` screens) must use the guarded wrapper rather than calling `useMutation` directly.
- Forms preserve user input on `OfflineMutationError` and surface the exact Serbian message in an alert banner.
