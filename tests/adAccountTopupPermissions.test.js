import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AD_ACCOUNT_TOPUP_PERMISSIONS,
  PERMISSIONS,
  ROLES,
  SYSTEM_ROLE_DEFAULTS,
} from "../lib/rbacCatalog.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readProjectFile = (relativePath) =>
  readFileSync(join(root, relativePath), "utf8");

function roleByKey(key) {
  return SYSTEM_ROLE_DEFAULTS.find((role) => role.key === key);
}

function canTopUp(role) {
  if (role.key === ROLES.ADMIN || role.key === ROLES.DIRECTOR) return true;
  return AD_ACCOUNT_TOPUP_PERMISSIONS.some((permission) =>
    role.permissions.includes(permission)
  );
}

describe("ad-account top-up permission policy", () => {
  it("accepts only the existing permissions that authorize top-ups", () => {
    assert.deepEqual(
      new Set(AD_ACCOUNT_TOPUP_PERMISSIONS),
      new Set([
        PERMISSIONS.VIEW_AD_ACCOUNTS_TOPUP,
        PERMISSIONS.MANAGE_AD_ACCOUNTS,
        PERMISSIONS.UNLIMITED_BALANCE,
      ])
    );
  });

  it("lets any one of the shared permissions authorize the action", () => {
    for (const permission of AD_ACCOUNT_TOPUP_PERMISSIONS) {
      assert.equal(
        canTopUp({ key: "synthetic", permissions: [permission] }),
        true,
        `${permission} alone must authorize a top-up`
      );
    }
    assert.equal(canTopUp({ key: "synthetic", permissions: [] }), false);
  });

  it("allows the operations and approval roles that can see the top-up page", () => {
    for (const key of [ROLES.KEY_MANAGER, ROLES.ACCOUNTS_MANAGER, ROLES.APPROVAL_MANAGER]) {
      assert.equal(canTopUp(roleByKey(key)), true, `${key} must be authorized`);
    }
  });

  it("still denies roles without any top-up permission", () => {
    for (const key of [
      ROLES.HR,
      ROLES.SUPPORT_EXECUTIVE,
      ROLES.TECHNICAL_MANAGER,
      ROLES.CUSTOMER,
    ]) {
      assert.equal(canTopUp(roleByKey(key)), false, `${key} must not be authorized`);
    }
  });

  it("wires the shared policy into the top-up API and the page/sidebar guard", () => {
    const routeSource = readProjectFile("app/api/admin/ad-accounts/top-up/route.js");
    const permissionsSource = readProjectFile("lib/permissions.js");
    const authSource = readProjectFile("lib/apiAuth.js");

    assert.match(
      routeSource,
      /requireAdmin\(\s*request,\s*AD_ACCOUNT_TOPUP_PERMISSIONS/,
      "the top-up route must authorize with AD_ACCOUNT_TOPUP_PERMISSIONS"
    );
    assert.match(
      permissionsSource,
      /AD_ACCOUNT_TOPUP_PERMISSIONS\.some\(/,
      "page/sidebar visibility must use the same shared policy"
    );
    assert.match(
      authSource,
      /requiredPermissions\.length !== requested\.length/,
      "requireAdmin must fail closed when no permission is supplied"
    );
    assert.match(
      authSource,
      /requiredPermissions\.some\(/,
      "requireAdmin must accept any one of the alternative permissions"
    );
  });

  it("never trusts client-supplied actor identity for a top-up", () => {
    const routeSource = readProjectFile("app/api/admin/ad-accounts/top-up/route.js");
    assert.ok(
      !/const\s*\{[^}]*performedBy[^}]*\}\s*=\s*await\s+request\.json\(\)/s.test(routeSource),
      "performedBy must come from the verified auth context, not the request body"
    );
    assert.match(
      routeSource,
      /performedByUid:\s*auth\.uid/,
      "audit metadata must record the verified actor uid"
    );
  });
});
