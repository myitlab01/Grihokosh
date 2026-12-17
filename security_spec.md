# Security Specification: Family Budget App

## 1. Data Invariants
1. **Ownership Isolation**: Every document in `/users/{userId}` and its subcollections (`accounts`, `budgets`, `budgetItems`, `expenses`, `deposits`) belongs strictly to `userId == request.auth.uid`.
2. **Verified Identity**: Write operations require an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
3. **Account-Expense Atomicity**: An `Expense` cannot be created without referencing an existing `Account` owned by the user, and the same batch must atomically deduct `expense.amount` from `account.balance` (`updatedAt == request.time`).
4. **Account-Deposit Atomicity**: A `Deposit` cannot be created without referencing an existing `Account` owned by the user, and the same batch must atomically add `deposit.amount` to `account.balance`.
5. **Strict Schemas & Size Bounds**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)`, strict regex IDs (`^[a-zA-Z0-9_\-]+$`), month keys (`^[0-9]{4}-(0[1-9]|1[0-2])$`), date strings (`^[0-9]{4}-[0-9]{2}-[0-9]{2}$`), numeric bounds, and server timestamps (`request.time`).
6. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` cannot change after creation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/uid1/accounts/acc1` with `auth == null`.
2. **Cross-User Read**: `GET /users/uid1/expenses/exp1` signed in as `uid2`.
3. **Unverified Email Write**: `CREATE /users/uid1/accounts/acc1` with `email_verified: false`.
4. **OwnerId Spoofing**: `CREATE /users/uid1/accounts/acc1` with `ownerId: "uid2"` while signed in as `uid1`.
5. **Shadow / Ghost Field Injection**: `CREATE /users/uid1/accounts/acc1` including extra field `isAdmin: true`.
6. **Orphan Expense Without Account**: `CREATE /users/uid1/expenses/exp1` referencing non-existent `accountId: "missing"`.
7. **Unbalanced Expense (No Account Deduction)**: `CREATE /users/uid1/expenses/exp1` (`amount: 500`) without updating `accounts/{accountId}.balance` in the same batch.
8. **Negative / Zero Expense Amount**: `CREATE /users/uid1/expenses/exp1` with `amount: -100` to inflate account balance.
9. **Client-Forged Timestamp**: `CREATE /users/uid1/budgets/2026-12` with arbitrary past/future `createdAt` not equal to `request.time`.
10. **Immutable Field Mutation**: `UPDATE /users/uid1/expenses/exp1` attempting to alter `createdAt` or `ownerId`.
11. **ID Poisoning**: `CREATE /users/uid1/accounts/bad$id/..` or `>128` char ID.
12. **Blanket List Query Bypass**: `LIST /users/uid1/expenses` without `ownerId == request.auth.uid` or signed in as `uid2`.
