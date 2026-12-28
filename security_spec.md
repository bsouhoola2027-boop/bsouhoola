# B.souHoolA Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Sequential Identity Integrity**: Every user gets a unique integer `userCode >= 1000` assigned inside a Firestore transaction and indexed at `/userCodes/{code}` with zero PII (no phone, email, or street address).
2. **PII Isolation**: `/users/{uid}` is strictly readable only by `uid` (owner) or verified Admin (`bsouhoola2027@gmail.com` with `email_verified == true`, or `/admins/{uid}`).
3. **Mutual-Acceptance Contact Gate**: Customer phone number, exact address, and GPS coordinates live exclusively in `/orders/{orderId}/private/contact`. A provider can read that document **only** when the parent `/orders/{orderId}` has `mutualAccepted == true && acceptedProviderId == request.auth.uid`.
4. **Fee Secrecy**: `/settings/platform` and `/providerFees/{orderId}` are strictly forbidden to regular clients; only Admin and the billed provider (for their own fee record) may read them.
5. **No Self-Assigned Admin/Approval**: Users cannot create `/admins/{uid}`, cannot set `primaryRole: 'admin'`, and cannot self-approve their provider status (`pending -> approved`) or lift a `suspended`/`banned` lock.
6. **Terminal State Locking**: Once an order reaches `completed` or `cancelled`, non-admin users cannot reopen or mutate its status (except the client adding the single `rated: true` mark on a completed order).
7. **Temporal & Structural Integrity**: `createdAt` and `updatedAt` must equal `request.time`. All strings carry strict `.size()` bounds. All document IDs pass `isValidId()`.
8. **Video Constraint**: Any attached order problem video must have `videoDurationSec >= 5 && videoDurationSec <= 10`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Admin Escalation on Registration**: Creating `/users/u1` with `{ primaryRole: "admin", ... }` -> **DENIED**.
2. **Provider Self-Approval**: Updating `/providers/p1` with `{ status: "approved" }` as the provider -> **DENIED**.
3. **Premature Phone Leak**: Provider reading `/orders/ord1/private/contact` while `mutualAccepted == false` -> **DENIED**.
4. **Wrong Provider Phone Leak**: Another provider reading `/orders/ord1/private/contact` even when `mutualAccepted == true` -> **DENIED**.
5. **Client Reading Provider Fee Ledger**: Client reading `/providerFees/ord1` or `/settings/platform` -> **DENIED**.
6. **Shadow Ghost Field**: Creating `/orders/ord1` with extra key `{ isPaidByAdmin: true }` -> **DENIED**.
7. **Unverified Admin Email Spoof**: Request with `token.email == "bsouhoola2027@gmail.com"` and `email_verified == false` -> **DENIED**.
8. **Reopening Completed Order**: Provider updating `/orders/ord1` from `completed` back to `in_progress` -> **DENIED**.
9. **Identity Spoofing on Order Create**: Client creating `/orders/ord1` with `clientId: "other_user"` -> **DENIED**.
10. **ID Poisoning**: Creating `/services/<150-char-junk>` -> **DENIED**.
11. **Video Duration Abuse**: Creating `/orders/ord1` with `videoUrl: "https://..."` and `videoDurationSec: 45` -> **DENIED**.
12. **Blanket User Listing**: Non-admin issuing `list` query on `/users` -> **DENIED**.
