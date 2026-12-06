# Custom password change mutation replacing library endpoint

Status: accepted

We removed the `changePassword` export from `@convex-dev/auth`'s `setupUsernamePassword` in `packages/backend/convex/auth.ts` and implemented `users.changePassword` in `packages/backend/convex/users.ts`. It validates the 8-character minimum, verifies the current password through `components.authPassword.public.verifyPassword` (preserving its rate limit as `RATE_LIMITED`), and updates the hash via `components.authPassword.public._internal_dangerous_setPassword({ minimumLength: 8 })` without revoking the caller's active session.

## Considered options

- **Expose `@convex-dev/auth`'s built-in `changePassword`:** Rejected because the library hard-codes a 10-character minimum password length, violating requirement pretp. 41 (minimum 8 characters) and disagreeing with `users.register`.

## Consequences

- Both `@bumerang/admin` (W4) and `@bumerang/mobile` (M5) call `api.users.changePassword` instead of `api.auth.changePassword`.
- Any future upgrade of `@convex-dev/auth` must re-verify the `verifyPassword` and `_internal_dangerous_setPassword` component signatures in `convex/users.test.ts`.
