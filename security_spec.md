# FinansTakip Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}/...` belongs strictly to `userId` and `data.ownerId == request.auth.uid`.
2. Only authenticated users with verified emails (`request.auth.token.email_verified == true`) can read or write their own data.
3. No user can read, list, update, or delete another user's profile or financial records.
4. `ownerId` and `createdAt` are immutable after document creation.
5. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. All document IDs match `^[a-zA-Z0-9_\\-]+$` with length 1..128.
7. Every string field is bounded by explicit `.size()` limits and validated against expected regex/enum constraints; no shadow fields are permitted (`hasOnly`).
8. Numeric amounts, limits, and counts are strictly type-checked (`is number` / `is int`) and bounded within valid domain ranges.

## 2. The "Dirty Dozen" Payloads
1. **Cross-Tenant Read**: User B attempts `get(/users/userA/accounts/acc1)` -> `PERMISSION_DENIED`.
2. **Cross-Tenant List**: User B attempts `list(/users/userA/expenses)` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` creates `/users/userA/accounts/acc1` -> `PERMISSION_DENIED`.
4. **Owner Spoofing on Create**: User A creates `/users/userA/expenses/exp1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: User A creates an Account with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Immutable `createdAt` Tampering**: User A updates an Expense changing `createdAt` -> `PERMISSION_DENIED`.
7. **Forged Client Timestamp**: User A creates a CreditCard with `updatedAt` set to a past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
8. **Invalid Document ID Poisoning**: User A creates a Person at `/users/userA/people/invalid id with spaces!` -> `PERMISSION_DENIED`.
9. **Oversized String DoS**: User A creates an Expense with a 5,000-character `description` -> `PERMISSION_DENIED`.
10. **Invalid Enum Injection**: User A creates an Account with `type: "crypto"` instead of `'cash' | 'bank'` -> `PERMISSION_DENIED`.
11. **Negative/Invalid Limit Poisoning**: User A creates a CreditCard with `cutoffDay: 99` or `limit: -500` -> `PERMISSION_DENIED`.
12. **Owner Mutation on Update**: User A updates `/users/userA/transactions/tx1` attempting to modify `ownerId` -> `PERMISSION_DENIED`.
