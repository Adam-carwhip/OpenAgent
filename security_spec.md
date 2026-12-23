# OpenAgent Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` belongs exclusively to `request.auth.uid == userId` with verified email (`email_verified == true`). No cross-user reads or writes are permitted.
2. Every document in `/conversations/{conversationId}` belongs exclusively to `ownerId == request.auth.uid` and `ownerId` and `createdAt` are immutable after creation.
3. Every document in `/conversations/{conversationId}/messages/{messageId}` MUST reference an existing parent conversation owned by `request.auth.uid`, with `ownerId == request.auth.uid`, `conversationId == path.conversationId`, and `createdAt == request.time`.
4. All document IDs (`userId`, `conversationId`, `messageId`) must satisfy `^[a-zA-Z0-9_\-]+$` and `size() <= 128`.
5. No shadow/ghost fields are allowed on create (`hasOnly`) or update (`affectedKeys().hasOnly(...)`).
6. All string lengths and array sizes are strictly bounded (messages `<= 32000` chars, `steps/osActions <= 15`, `sources <= 10`, title `1..120`, preview `0..200`, `messageCount` int `0..5000`).
7. Timestamps (`createdAt`, `updatedAt`) MUST equal `request.time` on creation, and `updatedAt` MUST equal `request.time` on update.
8. Default-deny catch-all closes all unlisted paths.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated read of conversations**: `GET /conversations/c1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Cross-user conversation read**: User B reads User A's `/conversations/cA` -> `PERMISSION_DENIED`.
3. **Blanket list scraping**: User B runs `list /conversations` without `where('ownerId', '==', uidB)` -> `PERMISSION_DENIED`.
4. **Owner spoofing on create**: User A creates `/conversations/c1` with `{ ownerId: "userB", ... }` -> `PERMISSION_DENIED`.
5. **Shadow/Ghost field injection**: User A creates `/conversations/c1` with extra `{ isAdmin: true }` -> `PERMISSION_DENIED`.
6. **ID poisoning**: User A creates `/conversations/` + `"a".repeat(200)` -> `PERMISSION_DENIED`.
7. **Forged timestamp on create**: User A creates `/conversations/c1` with `createdAt = Timestamp.fromDate(2020-01-01)` -> `PERMISSION_DENIED`.
8. **Immutable ownerId mutation**: User A updates `/conversations/c1` changing `ownerId` -> `PERMISSION_DENIED`.
9. **Unverified email write**: User A with `email_verified: false` creates `/conversations/c1` -> `PERMISSION_DENIED`.
10. **Orphaned / cross-tenant message write**: User B writes `/conversations/cA/messages/m1` -> `PERMISSION_DENIED`.
11. **Oversized message payload**: User A writes message with `text.length === 40000` (> 32000) -> `PERMISSION_DENIED`.
12. **PII cross-user profile read**: User B reads `/users/userA` (contains `email`) -> `PERMISSION_DENIED`.
