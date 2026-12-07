# Security Specification & Threat Model — TE-PARTS Firebase Integration

## 1. Data Invariants
1. **Member PII Isolation**: `/members/{uid}` contains PII (email, phone, address, business registration number). Only the owning verified user (`request.auth.uid == uid`) or a verified Admin may read a member document; only Admins may list `/members`.
2. **Active Member Gate (Master Gate)**: A user cannot write `/members/{uid}/cartItems/{cartItemId}` or create `/memberOrders/{orderId}` unless their parent `/members/{uid}` document exists and has `status == 'active'`.
3. **Zero Self-Assigned Privilege**: Members cannot write to `/admins/{uid}`, cannot set `status` to anything other than `'active'` on signup, and cannot modify their own `status` field after creation.
4. **Immutable Ownership & Timestamps**: `uid`, `orderId`, `partNumber` (cart items), and `createdAt` are immutable after creation. All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
5. **Order Terminal State Locking**: Once a `memberOrders/{orderId}` reaches `'출고완료'` or `'취소완료'`, non-admin users cannot update it. Regular members may only transition their own order from `'접수완료'` to `'취소요청'`.
6. **Bounded Payloads & Strict Keys**: Every string field has explicit `.size()` bounds, document IDs match `^[a-zA-Z0-9_\-]+$`, `items` arrays are bounded to `1..50`, and every create/update strictly enforces `hasAll` + `hasOnly` / `affectedKeys().hasOnly`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **PII Cross-Read**: Authenticated user B tries `get('/members/userA')` -> DENIED.
2. **Member Directory Scraping**: Authenticated non-admin tries `list('/members')` -> DENIED.
3. **Shadow Ghost Field on Member Create**: User A creates `/members/userA` with extra key `{ isAdmin: true }` -> DENIED (`hasOnly` blocks unknown keys).
4. **Self-Status Escalation**: Suspended user A tries to update `/members/userA` setting `status: 'active'` -> DENIED (`affectedKeys` blocks `status` for owner).
5. **Unverified Admin Email Spoof**: User with `email == 'edward.han76@gmail.com'` and `email_verified == false` tries `list('/members')` -> DENIED (`email_verified == true` enforced).
6. **Orphaned Cart Write Without Registration**: Signed-in user with no `/members/{uid}` doc tries to create `/members/{uid}/cartItems/206060-1` -> DENIED (Master Gate `isActiveMember(uid)`).
7. **Cross-User Cart Poisoning**: User B tries to write `/members/userA/cartItems/206060-1` -> DENIED (`isOwner(uid)`).
8. **ID Poisoning**: User A tries to create `/members/userA/cartItems/../../../etc` or 200-char ID -> DENIED (`isValidId`).
9. **Client Timestamp Forgery**: User A creates `/memberOrders/TE-123` with backdated `createdAt` (`!= request.time`) -> DENIED.
10. **Order Identity Spoofing**: User B creates `/memberOrders/TE-999` with `uid: 'userA'` -> DENIED (`incoming().uid == request.auth.uid`).
11. **Order State Shortcutting / Terminal Unlock**: User A updates their own order to `status: '출고완료'` or updates an already `'출고완료'` order -> DENIED.
12. **Unbounded Array / Value Poisoning**: User A creates `/memberOrders/TE-888` with `items.size() == 51` or `buyerName` of 500 chars -> DENIED.
