# Pending Work

## Phase 2 — Reference portal inspection & replication (deferred)

**Status:** Pending — the reference portal URL and login credentials were not available in this session/workspace during Phase 2, so this part was intentionally skipped as requested.

**To do later:**

1. Log in to the reference portal and inspect its existing **Refund** option.
2. Replicate the reference portal's complete Refunds UI, workflow, and functionality in the client dashboard (`app/user-dashboard/refunds/page.jsx`).
   - Phase 2 currently provides a working baseline page that lists the signed-in customer's own refund transactions from existing balance logs (`type: "refund"`) using the existing `/api/user/balance-logs` API. No refund request/approval workflow has been added yet.
3. Log in to the same reference portal and inspect its **My Account** area.
4. Replicate the reference portal's complete My Account functionality and UI for:
   - My Profile (`/user-dashboard/profile`)
   - Sign-in & Security (`/user-dashboard/sign-in-security`)
   - Notifications Setting (`/user-dashboard/notification-settings`)
   - Phase 2 currently provides these using the existing profile, password/device, and notification preference functionality.
5. **Do not include the Preference option in My Account** when replicating the reference portal.
6. After updating the pages to match the reference portal, remove this pending item.
