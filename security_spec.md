# Bawa & Co. Security Specification

## 1. Data Invariants
1. **Store Settings (`storeSettings/public`)**: Only the verified store owner (`ankushjibawa@gmail.com` with `email_verified == true`, or a UID in `/admins/{uid}`) may create or update payment links, UPI IDs, and merchant contact details.
2. **Reviews (`reviews/{reviewId}`)**: Publicly readable with zero PII. Creation requires a verified signed-in user matching `authorUid == request.auth.uid`, valid integer rating `1..5`, server `createdAt == request.time`, and `verifiedBuyer == false` unless admin. Only the review author or admin may edit or delete; authors cannot self-promote `verifiedBuyer`.
3. **Orders (`orders/{orderId}`)**: Strictly PII-isolated. Only the owning buyer (`customerUid == request.auth.uid`) or verified admin may `get` or `list` orders. Creation requires `status == 'pending'`, server timestamps, bounded `items` array (`1..10`), and strictly validated fields matching `firebase-blueprint.json`. Once finalized (`delivered` or `cancelled`), non-admins cannot update the order; on `pending` orders, buyers may only attach/update `paymentRef` and `updatedAt`.
4. **Admins (`admins/{adminUid}`)**: Client writes are unconditionally denied to prevent privilege escalation.

## 2. Dirty Dozen Attack Payloads
1. **Shadow field on Order create**: Include `isPaid: true` extra field -> `PERMISSION_DENIED`.
2. **Identity spoofing on Order create**: Set `customerUid` to another user's UID -> `PERMISSION_DENIED`.
3. **Status shortcutting on Order create**: Set `status: 'delivered'` on create -> `PERMISSION_DENIED`.
4. **Cross-user PII read**: User B calls `get` on User A's `orders/{orderId}` -> `PERMISSION_DENIED`.
5. **Blanket Order list query**: User B runs unfiltered `list` on `orders` -> `PERMISSION_DENIED`.
6. **Admin email spoofing**: Caller with `email: 'ankushjibawa@gmail.com'` and `email_verified: false` attempts to update `storeSettings/public` -> `PERMISSION_DENIED`.
7. **Self-assigned verifiedBuyer on Review create**: Non-admin submits `verifiedBuyer: true` -> `PERMISSION_DENIED`.
8. **Rating out of bounds**: Submit `rating: 9` or `rating: "5"` on Review -> `PERMISSION_DENIED`.
9. **Oversized ID poisoning**: Create `reviews/` doc with 300-character ID -> `PERMISSION_DENIED`.
10. **Client-forged timestamp**: Submit past timestamp for `createdAt` on Order or Review -> `PERMISSION_DENIED`.
11. **Non-admin editing Order total**: Buyer updates `totalAmount: 1` on pending order -> `PERMISSION_DENIED`.
12. **Self-assigned admin document**: User writes `admins/{theirUid}` -> `PERMISSION_DENIED`.
