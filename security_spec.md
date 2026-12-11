# Billora Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Single-Tenant PII & Financial Ownership**: Every document under `/users/{userId}`, `/users/{userId}/items/{itemId}`, `/users/{userId}/parties/{partyId}`, `/users/{userId}/invoices/{invoiceId}`, `/users/{userId}/devices/{deviceId}`, and `/users/{userId}/settings/{settingId}` belongs exclusively to `userId`. Non-owners have zero read or write access.
2. **Master Gate Relational Sync**: All subcollection writes (`items`, `parties`, `invoices`, `devices`, `settings`) verify the parent `/users/{userId}` document exists and belongs to `request.auth.uid`.
3. **Email Verification Enforcement**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` can never be changed after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
5. **Strict Schema & Key Allowlisting**: Every create enforces `hasAll` + `hasOnly` and every update enforces `isValid[Entity](incoming())` plus action-based `affectedKeys().hasOnly(...)` to block shadow fields and value poisoning.
6. **Terminal State Locking on Invoices**: Once an invoice reaches `status == 'paid'`, its status and financial totals are locked against client tampering.
7. **Bounded Arrays & String Limits**: Invoice `items` array is strictly bounded (`1 <= items.size() <= 50`) and type-checked (`items[0] is map`), and every string field (including `qrCode`, `deviceName`, `termsText`) has explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read** on `/users/user_a/invoices/inv_1` -> `PERMISSION_DENIED`.
2. **Cross-Tenant PII Read** by `user_b` on `/users/user_a` -> `PERMISSION_DENIED`.
3. **Unverified Email Write** (`email_verified: false`) creating `/users/user_a/items/item_1` -> `PERMISSION_DENIED`.
4. **Identity Spoofing** creating `/users/user_a/devices/dev_1` with `ownerId: "user_b"` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection** creating `/users/user_a` with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning** creating `/users/user_a/items/../../../bad$id` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery** creating `/users/user_a/devices/dev_1` with client-chosen `createdAt` != `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Field Mutation** updating `ownerId` or `createdAt` on `/users/user_a/settings/workspace` -> `PERMISSION_DENIED`.
9. **Terminal State Bypass** updating `status` from `paid` back to `unpaid` on `/users/user_a/invoices/inv_1` -> `PERMISSION_DENIED`.
10. **Array Overflow / Type Poisoning** creating `/users/user_a/invoices/inv_2` with `items: []` or `items: ["bad"]` -> `PERMISSION_DENIED`.
11. **Invalid Enum Injection** creating `/users/user_a/devices/dev_2` with `deviceType: "server_farm"` -> `PERMISSION_DENIED`.
12. **Blanket List Query Scraping** by `user_b` listing `/users/user_a/devices` or `/users/user_a/parties` -> `PERMISSION_DENIED`.
