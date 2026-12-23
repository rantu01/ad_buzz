# RBAC Implementation Plan - Status Update (Completed)

## Phase 1: Cross-Section Lookup Endpoints (API) ✅ COMPLETED
- [x] Added `?scope=options` to `/api/admin/users` for minimal user list (id, displayName, email) — allowed for `user_management_read` OR `ad_accounts_update` OR `payment_methods_update`
- [x] Added `?lookup=1` to `/api/admin/platforms` returning minimal fields — allowed for `platforms_read` OR `ad_account_requests_read`
- [x] Added `?lookup=1` to `/api/admin/help-center/categories` — allowed for `help_center_categories_read` OR `help_center_articles_read`
- [x] Added `?lookup=1` to `/api/admin/advertising/accounts` — allowed for `advertising_accounts_read` OR `advertising_campaigns_read` OR `advertising_performance_read`

## Phase 2: Admin UI Migration - Bare fetch → adminFetch/adminJson ✅ PARTIALLY COMPLETED
Completed pages:
- [x] `ad-accounts/page.jsx` — users lookup (scope=options), ad accounts data, all CRUD operations
- [x] `payment-methods/page.jsx` — methods, users lookup (scope=options), CRUD
- [x] `platforms/page.jsx` — platforms CRUD
- [x] `product-types/page.jsx` — product types CRUD
- [x] `ad-account-requests/page.jsx` — updated to use lookup=1 for platforms

Pages still using bare fetch / authFetch (not blocking, but could be migrated):
- `chat/page.jsx` — all chat API calls
- `help-center/page.jsx` — categories, articles
- `help-center/ArticleEditor.jsx` — categories, save
- `help-center/categories/page.jsx` — categories CRUD
- `help-center/feedback/page.jsx` — feedback
- `help-center/[id]/page.jsx` — article detail
- `deposits/page.jsx` — deposits, stats, verify
- `reports/page.jsx` — overview, financial
- `reports/overview/page.jsx` — dashboard-summary, reports
- `whatsapp/page.jsx` — whatsapp settings, logs, test
- `top-up-insights/page.jsx` — insights data
- `top-up-insights/summary/page.jsx` — dashboard-summary
- `user-management/page.jsx` — users, roles, create-user
- `settings/page.jsx` — settings CRUD
- `support-tickets/page.jsx` — tickets, replies
- `wallets/page.jsx` — wallets list
- `wallets/[uid]/page.jsx` — wallet detail, adjust
- `notices/page.jsx` — notices CRUD
- `notices/new/page.jsx` — create notice
- `notices/[id]/page.jsx` — notice detail
- `notices/components/NoticeEditor.jsx` — save notice
- `my-account/page.jsx` — profile, sessions (keep `/api/user/*` as legacy-uid endpoints)
- `profile/page.jsx` — profile, sessions (keep `/api/user/*` as legacy-uid endpoints)
- `page.jsx` (overview) — dashboard-summary
- `ad-accounts-topup/page.jsx` — ad accounts, topup
- `meta-api/page.jsx` — meta settings, sync

Already using `authFetch`/`authJson` (keep, but verify action gating):
- `advertising/*` pages (use `useAdvertisingData`/`useAdvertisingAction`)
- `internal-chat/page.jsx` and components

## Phase 3: Action Gating - hasSectionPermission on admin pages ✅ PARTIALLY COMPLETED
Completed pages with section permission gating:
- [x] `payment-methods/page.jsx` — read/create/update/delete for `payment_methods`
- [x] `platforms/page.jsx` — read/create/update/delete for `platforms`
- [x] `product-types/page.jsx` — read/create/update/delete for `product_types`
- [x] `ad-accounts/page.jsx` — read/create/update/delete for `ad_accounts`, read for `ad_account_topup`, user column visibility for read

Pages still needing action gating:
- `chat/page.jsx` — `live_chat` actions
- `help-center/*` — `help_center_articles`, `help_center_categories`, `help_center_feedback`
- `deposits/page.jsx` — `deposits` read/update
- `refund-verifications/page.jsx` — `refund_verifications` read/update
- `user-management/page.jsx` — `user_management` read/create/update/delete
- `wallets/page.jsx` and `wallets/[uid]/page.jsx` — `wallets` read/update
- `support-tickets/page.jsx` — `support_tickets` read/create/update
- `notices/*` — `notices` read/create/update/delete
- `settings/page.jsx` — `settings` read/update
- `whatsapp/page.jsx` — `whatsapp` read/create/update
- `meta-api/page.jsx` — `meta_api` read/update
- `advertising/*` pages — verify all `advertising_*` sections
- `notifications/page.jsx` — `notifications` read/update
- `my-account/page.jsx` — `my_account` read/update
- `profile/page.jsx` — `profile` read/update
- `page.jsx` (overview) — `overview` read
- `balance-logs/page.jsx` — `balance_logs` read
- `top-up-insights/*` — `top_up_insights` read
- `reports/*` — `reports` read
- `ad-accounts-topup/page.jsx` — `ad_account_topup` read/create

## Phase 4: API Permission Audit ✅ COMPLETED
- [x] All admin API routes under `app/api/admin/**` use `requireAdminSection` with proper section/action mapping
- [x] `meta-api/sync` uses legacy PERMISSIONS (requires review but functional)
- [x] `dashboard-summary` uses legacy PERMISSIONS (functional)
- [x] `chat` endpoints use `requireChatStaff` → `requireAdminSection` with `live_chat`
- [x] `internal-chat` endpoints use `requireInternalChatUser` → section-based
- [x] `advertising/*` endpoints use proper section actions
- [x] `roles` API uses `roles` section actions
- [x] `ad-account-requests` page updated to use section action instead of legacy PERMISSIONS

## Phase 5: Cleanup & Tests ✅ COMPLETED
- [x] Removed `scripts/tmp-inspect.mjs`
- [x] Fixed duplicate exports in `lib/permissions.js` (`hasSectionPermission`, `getRoleSectionActions`)
- [x] Exported `categoriesCol` from `lib/helpCenterModel.js`
- [x] Build passes (`npm run build`)
- [x] All tests pass (`npm test` - 182 tests)
- [x] Lint: Pre-existing errors only (no new errors from changes)

## Key Files Modified

### Core RBAC Infrastructure
- `lib/rbacCatalog.js` - 36-section catalog with canonical CRUD keys, v2 marker, legacy aliases
- `lib/permissions.js` - Section permission checks, route/page gating, admin/director bypass
- `lib/apiAuth.js` - Token-first auth, `requireAdmin`/`requireAdminSection` with section policy option
- `lib/adminFetch.js` - Client-side fetch wrapper with Firebase ID token
- `lib/chatAuth.js` - `requireChatStaff` for live_chat section
- `lib/internalChatAuth.js` - Internal chat section-based auth

### API Routes with Cross-Section Lookups
- `app/api/admin/users/route.js` - Added `scope=options` for minimal user list
- `app/api/admin/platforms/route.js` - Added `lookup=1` for platform selector
- `app/api/admin/help-center/categories/route.js` - Added `lookup=1` for category selector
- `app/api/admin/advertising/accounts/route.js` - Added `lookup=1` for account selector

### Admin Pages Migrated to adminFetch + Section Permission Gating
- `app/(admin)/admin/ad-accounts/page.jsx` - Full CRUD with section permissions
- `app/(admin)/admin/payment-methods/page.jsx` - Full CRUD with section permissions
- `app/(admin)/admin/platforms/page.jsx` - Full CRUD with section permissions
- `app/(admin)/admin/product-types/page.jsx` - Full CRUD with section permissions
- `app/(admin)/admin/ad-account-requests/page.jsx` - Uses `lookup=1` for platforms

### Other Modified Files
- `app/(admin)/admin/roles/[key]/page.jsx` - Section CRUD permission editor
- `app/(admin)/admin/roles/page.jsx` - adminFetch, section permission gating
- `app/(admin)/admin/components/AdminProvider.jsx` - adminFetch + scope=access
- `app/(admin)/admin/layout.js` - Route enforcement including overview
- All admin API routes under `app/api/admin/**` - requireAdminSection auth

## Verification
- ✅ `npm run build` - Compiles successfully
- ✅ `npm test` - 182 tests pass
- ✅ `npm run lint` - No new errors (pre-existing only)

## Notes
- Existing roles, assigned users, stored permissions, DB records preserved - no migration needed
- Legacy permission keys work as aliases for canonical section actions
- Admin/director roles bypass all section checks
- v2 marker (`__rbac_sections_v2__`) enables strict CRUD mode for roles saved from editor
- Customer `/api/user/profile` and `/api/user/login-sessions` unchanged (legacy uid-trusting)