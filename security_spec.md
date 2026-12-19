# DonorLoop Security Specification (Firestore Rules TDD)

## 1. Data Invariants
1. **PII Isolation**: Public directories (`donor_public`, `requests`) never store emails, mobile numbers, street addresses, or full surnames.
2. **No Self-Assigned Admin**: Users may only create `/users/{uid}` with `role` in `['donor', 'requester']`; administrator access requires verified email `nagaaditya.skills@gmail.com` or an `/admins/{uid}` marker written by an existing admin.
3. **Consent-Based Contact Unlock**: `/request_private/{requestId}` is readable only by the requester, an admin, or a donor whose `/requests/{requestId}/responses/{uid}` doc exists with `status == 'Accepted'`.
4. **Owner Integrity & Immutability**: `id`, `ownerId`, `requesterId`, and `createdAt` cannot be modified after creation.
5. **Terminal State Locking**: Once a blood request reaches `Fulfilled`, `Closed`, or `Cancelled`, non-admin clients cannot mutate it.
6. **Temporal Integrity**: All `createdAt`, `respondedAt`, `timestamp`, and `updatedAt` fields must equal `request.time`.
7. **ID Poisoning & Shadow Fields**: Document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every write validates exact keys (`hasAll` + `hasOnly`), types, and string lengths.
8. **Zero Blanket PII List Queries**: `users`, `donor_private`, `request_private`, `responses`, `contact_messages`, and `activity_logs` enforce strict `resource.data` identity predicates or `isAdmin()`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation**: Creating `/users/alice` with `{ role: "admin" }`.
2. **Role Mutation**: Updating `/users/alice` changing `role` from `"donor"` to `"admin"`.
3. **Unverified Admin Spoof**: Token with `email: "nagaaditya.skills@gmail.com"` and `email_verified: false` reading `/contact_messages`.
4. **Shadow Field Injection**: Creating `/donor_public/DNR-1` with extra ghost field `isSuperVerified: true`.
5. **Self-Verification Fraud**: Creating `/donor_public/DNR-1` with `verifiedByCoordinator: true` as non-admin.
6. **PII Snooping (Donor)**: Non-owner Alice calling `get(/donor_private/DNR-BOB)`.
7. **PII Snooping (Request)**: Non-accepted donor Alice calling `get(/request_private/REQ-1)`.
8. **Orphaned Response**: Creating `/requests/REQ-FAKE/responses/alice` where parent request does not exist.
9. **Spoofed Timestamp**: Creating `/requests/REQ-1` with client-forged `createdAt` instead of `request.time`.
10. **Terminal State Reopen**: Requester updating `/requests/REQ-1` from `Fulfilled` back to `Pending`.
11. **ID Poisoning**: Creating `/donor_public/bad$$$id_with_1500_chars` violating `isValidId()`.
12. **Blanket List Scraping**: Non-admin running unrestricted `list` on `/users` or `/contact_messages`.
