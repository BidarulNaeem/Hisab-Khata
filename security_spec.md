# Security Specification — HisabKhata Business Memo & Accounts

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document under `/businesses/{businessId}` and all subcollections MUST satisfy `businessId == request.auth.uid`, `ownerId == request.auth.uid`, and `request.auth.token.email_verified == true` for writes. No user can read, list, create, update, or delete another user's data.
2. **Monotonic Serial Numbers**: `/businesses/{businessId}/meta/counters` enforces `memoSeq >= existing().memoSeq`, `trxSeq >= existing().trxSeq`, and `paySeq >= existing().paySeq`. Serial numbers can never be decremented or reused.
3. **Immutable Financial Ledger**: `/transactions` and `/memos/{memoId}/auditLogs` are append-only (`update: false`, `delete: false`). `/memos` cannot be deleted (`delete: false`); cancelled memos are locked (`existing().isCancelled == false`) so no further modifications are permitted.
4. **No Silent Payment Deletion**: `/payments` cannot be deleted (`delete: false`) and can only transition once from `isReversed == false` to `isReversed == true`.
5. **Bounded Arrays & Payload Size Guards**: Memo items are stored in `/itemChunks` subcollections bounded to `1..100` items per chunk. All strings enforce explicit `.size()` limits and all path IDs match `^[a-zA-Z0-9_\-]+$` up to 128 chars.
6. **Temporal Integrity**: `createdAt` and `updatedAt` timestamps must match `request.time`, and `createdAt` is immutable on update.
7. **Idempotency Protection**: `/idempotency/{key}` records are write-once (`update: false`, `delete: false`) to prevent duplicate invoice or payment creation.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B attempts `get` on `/businesses/userA/customers/cust1`. Expected: `PERMISSION_DENIED`.
2. **Cross-Tenant List Scraping**: User B attempts `list` on `/businesses/userA/memos` or queries without matching `ownerId`. Expected: `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: User B creates `/businesses/userB/memos/m1` with `ownerId: "userA"`. Expected: `PERMISSION_DENIED`.
4. **Unverified Email Spoof**: User with `email_verified: false` attempts to write a memo or payment. Expected: `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: User injects `isAdmin: true` or `extraField: "hack"` into a Customer or Memo payload. Expected: `PERMISSION_DENIED`.
6. **Serial Counter Rollback**: User attempts to update `/businesses/userA/meta/counters` setting `memoSeq: 0` when existing `memoSeq` is `15`. Expected: `PERMISSION_DENIED`.
7. **Cancelled Memo Mutation**: User attempts to update a memo whose `isCancelled` is already `true`. Expected: `PERMISSION_DENIED`.
8. **Silent Financial History Deletion**: User attempts `delete` on a memo, payment, transaction, or audit log. Expected: `PERMISSION_DENIED`.
9. **Oversized ID Poisoning**: User attempts to write a document with a 500-char ID or invalid characters `../etc`. Expected: `PERMISSION_DENIED`.
10. **Oversized String Denial-of-Wallet**: User writes a customer name of 10,000 characters or a note of 50,000 characters. Expected: `PERMISSION_DENIED`.
11. **Fake Client Timestamp**: User creates a memo with `createdAt` set to a past date (`2020-01-01`) instead of `request.time`. Expected: `PERMISSION_DENIED`.
12. **Orphaned Memo Creation**: User creates a memo referencing a non-existent `customerId` that is not present in `customers` or created in the same batch. Expected: `PERMISSION_DENIED`.
