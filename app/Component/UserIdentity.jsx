"use client";

/**
 * Consistent highlight styling for user identities across the system.
 *
 * - Customer (regular user): highlight "User Name" and "Group No".
 * - System user (admin/staff): highlight "Display Name" instead.
 *
 * Use the exported primitives to keep styling consistent everywhere.
 */

const NAME_CLASS =
  "inline-flex items-center max-w-full rounded-md bg-primary-100 px-1.5 py-0.5 font-semibold text-primary-700 ring-1 ring-inset ring-primary-200/70 break-words";

const GROUP_CLASS =
  "inline-flex items-center max-w-full rounded-md bg-secondary-100 px-1.5 py-0.5 font-semibold text-secondary-700 ring-1 ring-inset ring-secondary-200/70 font-mono break-words";

const NAME_TEXT_CLASS = "font-semibold text-primary-700";
const GROUP_TEXT_CLASS = "font-semibold text-secondary-700";

function pickName({ displayName, userName, name, email, uid, fallback = "—" }) {
  return displayName || userName || name || email || uid || fallback;
}

function pickGroup({ groupNo, groupName, group, groupId }) {
  return groupNo ?? groupName ?? group ?? groupId ?? "";
}

export function isSystemUserRole(role) {
  const r = String(role || "").toLowerCase().trim();
  return r !== "" && r !== "customer" && r !== "user";
}

/** Highlighted name pill. Use for User Name (customers) or Display Name (system users). */
export function HighlightedName({ name, fallback = "—", className = "", as: Tag = "span", title }) {
  const value = name || fallback;
  return (
    <Tag className={`${NAME_CLASS} ${className}`.trim()} title={title ?? (typeof value === "string" ? value : undefined)}>
      <span className="truncate">{value}</span>
    </Tag>
  );
}

/** Highlighted Group No pill. */
export function HighlightedGroupNo({ groupNo, fallback = "", className = "", as: Tag = "span", showEmpty = false, title }) {
  const raw = groupNo ?? "";
  const value = String(raw).trim();
  if (!value && !showEmpty) return null;
  const display = value || fallback || "—";
  return (
    <Tag className={`${GROUP_CLASS} ${className}`.trim()} title={title ?? display}>
      <span className="truncate">{display}</span>
    </Tag>
  );
}

/**
 * Renders a user's highlighted identity.
 * - Customers: highlights User Name + Group No.
 * - System users: highlights Display Name (and group no only if present/requested).
 */
export function UserIdentity({
  user,
  name,
  groupNo,
  role,
  isSystem,
  showGroup = true,
  showGroupForSystem = false,
  nameFallback = "—",
  groupFallback = "",
  className = "",
  nameClassName = "",
  groupClassName = "",
  layout = "inline", // "inline" | "stack"
  size = "sm", // "sm" | "xs"
}) {
  const resolvedRole = role ?? user?.role;
  const system = typeof isSystem === "boolean" ? isSystem : isSystemUserRole(resolvedRole);
  const resolvedName = name ?? pickName(user || {});
  const resolvedGroup = groupNo ?? pickGroup(user || {});
  const shouldShowGroup = showGroup && (system ? showGroupForSystem : true) && String(resolvedGroup ?? "").trim() !== "";

  const sizeClass = size === "xs" ? "text-[11px] leading-4" : "text-xs leading-5";

  if (layout === "stack") {
    return (
      <span className={`inline-flex flex-col items-start gap-1 min-w-0 ${className}`.trim()}>
        <HighlightedName name={resolvedName} fallback={nameFallback} className={`${sizeClass} ${nameClassName}`.trim()} />
        {shouldShowGroup ? (
          <HighlightedGroupNo groupNo={resolvedGroup} fallback={groupFallback} className={`${sizeClass} ${groupClassName}`.trim()} />
        ) : null}
      </span>
    );
  }

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 min-w-0 ${className}`.trim()}>
      <HighlightedName name={resolvedName} fallback={nameFallback} className={`${sizeClass} ${nameClassName}`.trim()} />
      {shouldShowGroup ? (
        <HighlightedGroupNo groupNo={resolvedGroup} fallback={groupFallback} className={`${sizeClass} ${groupClassName}`.trim()} />
      ) : null}
    </span>
  );
}

/** Inline text-only highlight (no pill) for tight spaces. */
export function HighlightedNameText({ name, fallback = "—", className = "" }) {
  const value = name || fallback;
  return <span className={`${NAME_TEXT_CLASS} ${className}`.trim()} title={typeof value === "string" ? value : undefined}>{value}</span>;
}

export function HighlightedGroupNoText({ groupNo, fallback = "", className = "" }) {
  const value = String(groupNo ?? "").trim() || fallback;
  if (!value) return null;
  return <span className={`${GROUP_TEXT_CLASS} ${className}`.trim()} title={value}>{value}</span>;
}

export default UserIdentity;
