# BACKLOG — sdk/

Decided real work, not for now. See [`TODO.md`](TODO.md) for open, actionable items.

## Specified, awaiting build sign-off

### Register the `details.server_code` error codes (owner, 2026-10-19)

- [ ] **Register `password_too_short`, `password_too_long`, `delivery_unavailable`,
  `identifier_collision`, `no_email_to_resend` and `invalid_username` in a LATER release, not R7+R9.**
  The owner ruled (2026-10-19) that they stay unregistered this release and are registered later as a
  BREAKING change: each moves off `details.server_code` (SPEC §3.1), so it needs a `### Breaking`
  changelog line in go, ts and java and a partner notice. In the same change: rewrite the SPEC §3.1
  "deliberately NOT registered" notes, the tests that pin `delivery_unavailable` as unregistered
  (go `messaging_test.go`, java `MessagingClientTest`, ts `messaging.test.ts`, `auth-sendlogin.test.ts`),
  keep `IsDeliveryUnavailable` reading both `.code` and `server_code`, then re-vendor the issuer's
  docclaims so `no_email_to_resend` leaves `internal/docclaims/undocumented_error_codes.txt`.

*Review 2026-12-05:* still 'Deliberately NOT registered' at `sdk/SPEC.md:527-529`. Owner-ruled for a later release; breaking, so it needs the partner notice.
