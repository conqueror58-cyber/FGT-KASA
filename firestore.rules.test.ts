/**
 * Security Rules Verification Suite (Dirty Dozen Payloads)
 * Reference specification matching security_spec.md & firestore.rules.
 */

export interface DirtyDozenScenario {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Cross-Tenant Read',
    targetPath: '/users/userA/accounts/acc1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'isOwner(userA) fails when request.auth.uid != userA',
  },
  {
    id: 2,
    name: 'Cross-Tenant List',
    targetPath: '/users/userA/expenses',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'isOwner(userA) && existing().ownerId == request.auth.uid rejects non-owner',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    targetPath: '/users/userA/accounts/acc1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isSignedIn() requires request.auth.token.email_verified == true',
  },
  {
    id: 4,
    name: 'Owner Spoofing on Create',
    targetPath: '/users/userA/expenses/exp1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidExpense enforces data.ownerId == userA && data.ownerId == request.auth.uid',
  },
  {
    id: 5,
    name: 'Shadow Field Injection',
    targetPath: '/users/userA/accounts/acc1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'data.keys().hasOnly(...) rejects unknown keys like isAdmin',
  },
  {
    id: 6,
    name: 'Immutable createdAt Tampering',
    targetPath: '/users/userA/expenses/exp1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().createdAt == existing().createdAt rejects mutation',
  },
  {
    id: 7,
    name: 'Forged Client Timestamp',
    targetPath: '/users/userA/creditCards/card1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().updatedAt == request.time requires serverTimestamp()',
  },
  {
    id: 8,
    name: 'Invalid Document ID Poisoning',
    targetPath: '/users/userA/people/invalid id!',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId(personId) enforces ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 9,
    name: 'Oversized String DoS',
    targetPath: '/users/userA/expenses/exp1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'data.description.size() <= 160 blocks oversized strings',
  },
  {
    id: 10,
    name: 'Invalid Enum Injection',
    targetPath: '/users/userA/accounts/acc1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'data.type in ["cash", "bank"] rejects arbitrary enums',
  },
  {
    id: 11,
    name: 'Negative/Invalid Limit Poisoning',
    targetPath: '/users/userA/creditCards/card1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'data.limit >= 0 and cutoffDay in 1..31 block out-of-range numbers',
  },
  {
    id: 12,
    name: 'Owner Mutation on Update',
    targetPath: '/users/userA/transactions/tx1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().ownerId == existing().ownerId and affectedKeys().hasOnly(...) block ownerId change',
  },
];
