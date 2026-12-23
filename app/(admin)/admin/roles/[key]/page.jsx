"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Swal from "sweetalert2";
import { useAdmin } from "../../components/AdminProvider";
import { hasSectionPermission } from "@/lib/permissions";
import { adminFetch } from "@/lib/adminFetch";
import {
  RBAC_SECTIONS_V2_MARKER,
  SECTION_ACTION_LABELS,
  getEffectiveSectionActions,
  sectionActionKey,
} from "@/lib/rbacCatalog";
import { ArrowLeft, Save, ShieldCheck, MonitorSmartphone, CheckSquare, Square } from "lucide-react";

export default function EditRolePage({ params }) {
  const { key } = use(params);
  const router = useRouter();
  const { profile, access } = useAdmin();
  const role = profile?.role || "customer";
  const canUpdate = hasSectionPermission(role, "roles", "update", access?.permissions);

  const [roleDoc, setRoleDoc] = useState(null);
  const [catalog, setCatalog] = useState({ sectionGroups: [], level2RouteGroups: [] });
  const [selectedActions, setSelectedActions] = useState(() => new Set());
  const [initialActions, setInitialActions] = useState(() => new Set());
  const [level2Routes, setLevel2Routes] = useState([]);
  const [unrestricted, setUnrestricted] = useState(false);
  const [description, setDescription] = useState("");
  const [activeTab, setActiveTab] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await adminFetch("/api/admin/roles");
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          throw new Error(data.message || "Failed to load roles.");
        }
        const found = (data.roles || []).find((r) => r.key === key);
        if (!found) {
          await Swal.fire("Not found", "This role does not exist.", "error");
          router.replace("/admin/roles");
          return;
        }
        const loadedCatalog = {
          sectionGroups: data.catalog?.sectionGroups || [],
          level2RouteGroups: data.catalog?.level2RouteGroups || [],
        };
        setRoleDoc(found);
        setCatalog(loadedCatalog);
        const effective = getEffectiveSectionActions(found.permissions || []);
        const nextSelected = new Set();
        for (const group of loadedCatalog.sectionGroups) {
          for (const section of group.sections || []) {
            for (const action of effective[section.key] || []) {
              nextSelected.add(sectionActionKey(section.key, action));
            }
          }
        }
        setSelectedActions(nextSelected);
        setInitialActions(new Set(nextSelected));
        setUnrestricted(!Array.isArray(found.level2Routes));
        setLevel2Routes(Array.isArray(found.level2Routes) ? found.level2Routes : []);
        setDescription(found.description || "");
        const first = loadedCatalog.sectionGroups[0];
        setActiveTab(first ? first.key : "level2");
      } catch (error) {
        await Swal.fire("Error", error.message || "Failed to load role.", "error");
        router.replace("/admin/roles");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [key, router]);

  const allActionKeys = useMemo(
    () =>
      (catalog.sectionGroups || []).flatMap((group) =>
        (group.sections || []).flatMap((section) =>
          (section.actions || []).map((action) => action.permission)
        )
      ),
    [catalog]
  );

  const allSelected =
    allActionKeys.length > 0 && allActionKeys.every((permission) => selectedActions.has(permission));

  const tabs = useMemo(() => {
    const groups = (catalog.sectionGroups || []).map((group) => {
      const keys = (group.sections || []).flatMap((section) =>
        (section.actions || []).map((action) => action.permission)
      );
      return {
        key: group.key,
        label: group.label,
        total: keys.length,
        active: keys.filter((permission) => selectedActions.has(permission)).length,
      };
    });
    const allRoutes = (catalog.level2RouteGroups || []).flatMap((group) => group.routes);
    groups.push({
      key: "level2",
      label: "Level 2 Pages",
      type: "routes",
      total: allRoutes.length,
      active: unrestricted ? allRoutes.length : level2Routes.length,
    });
    return groups;
  }, [catalog, selectedActions, level2Routes, unrestricted]);

  const activeGroup = (catalog.sectionGroups || []).find((group) => group.key === activeTab);

  function setActionsFor(keys, on) {
    setSelectedActions((prev) => {
      const next = new Set(prev);
      for (const permission of keys) {
        if (on) next.add(permission);
        else next.delete(permission);
      }
      return next;
    });
  }

  function togglePermission(permission) {
    setSelectedActions((prev) => {
      const next = new Set(prev);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      return next;
    });
  }

  function sectionActionKeys(section) {
    return (section.actions || []).map((action) => action.permission);
  }

  function toggleSection(section) {
    const keys = sectionActionKeys(section);
    const allOn = keys.length > 0 && keys.every((permission) => selectedActions.has(permission));
    setActionsFor(keys, !allOn);
  }

  function toggleGroup(group, on) {
    const keys = (group.sections || []).flatMap((section) => sectionActionKeys(section));
    setActionsFor(keys, on);
  }

  function toggleAll(on) {
    setActionsFor(allActionKeys, on);
  }

  function toggleRoute(path) {
    setLevel2Routes((prev) => (prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]));
  }

  function toggleRouteGroup(routes, on) {
    const paths = routes.map((r) => r.path);
    setLevel2Routes((prev) => (on ? [...new Set([...prev, ...paths])] : prev.filter((p) => !paths.includes(p))));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const permissions = [
        RBAC_SECTIONS_V2_MARKER,
        ...allActionKeys.filter((permission) => selectedActions.has(permission)),
      ];
      const res = await adminFetch("/api/admin/roles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callerUid: profile?.uid,
          key,
          description,
          permissions,
          level2Routes: unrestricted ? null : level2Routes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to save role.");
      await Swal.fire({ icon: "success", title: "Role Updated", text: "Changes apply to Level 1 and Level 2 immediately.", timer: 2000, showConfirmButton: false });
      router.replace("/admin/roles");
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-5 sm:space-y-6 animate-pulse" role="status" aria-label="Loading role permissions">
        {/* Header Skeleton */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-slate-200" />
            <div className="space-y-2">
              <div className="h-6 w-48 bg-slate-200 rounded" />
              <div className="h-4 w-64 bg-slate-200 rounded" />
            </div>
          </div>
        </div>
        {/* Description Skeleton */}
        <div className="space-y-2">
          <div className="h-4 w-32 bg-slate-200 rounded" />
          <div className="h-10 w-full bg-slate-200 rounded-xl" />
        </div>
        {/* Stats & Actions Skeleton */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="h-5 w-48 bg-slate-200 rounded" />
            <div className="h-8 w-32 bg-slate-200 rounded-lg" />
          </div>
        </div>
        {/* Tabs Skeleton */}
        <div className="flex gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="flex shrink-0 items-center gap-2 rounded-lg px-4 py-2.5">
              <div className="h-4 w-20 bg-slate-200 rounded" />
              <div className="h-5 w-12 bg-slate-200 rounded-full" />
            </div>
          ))}
        </div>
        {/* Content Area Skeleton */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 border-b border-slate-100 pb-4">
            <div className="h-5 w-48 bg-slate-200 rounded mb-1" />
            <div className="h-4 w-64 bg-slate-200 rounded" />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="rounded-xl border border-slate-200 p-4">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="h-4 w-40 bg-slate-200 rounded mb-1" />
                    <div className="h-3 w-48 bg-slate-200 rounded" />
                    <div className="h-2 w-24 bg-slate-200 rounded mt-1" />
                  </div>
                  <div className="h-7 w-16 bg-slate-200 rounded-lg shrink-0" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {Array.from({ length: 4 }).map((__, j) => (
                    <div key={j} className="h-10 bg-slate-200 rounded-lg" />
                  ))}
                </div>
                <div className="mt-2 h-3 w-32 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
  if (!roleDoc) return null;

  const actionsDirty =
    JSON.stringify([...selectedActions].sort()) !== JSON.stringify([...initialActions].sort());
  const dirty =
    actionsDirty ||
    description !== (roleDoc.description || "") ||
    unrestricted !== !Array.isArray(roleDoc.level2Routes) ||
    (!unrestricted && JSON.stringify([...level2Routes].sort()) !== JSON.stringify([...(roleDoc.level2Routes || [])].sort()));
  const selectedCount = allActionKeys.filter((permission) => selectedActions.has(permission)).length;

  return (
    <div>
      <Link href="/admin/roles" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Back to Manage Roles
      </Link>

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Edit Role: {roleDoc.name}
              {roleDoc.isSystem && (
                <span className="ml-2 rounded-full bg-slate-900 px-2 py-0.5 align-middle text-[10px] font-semibold uppercase text-white">System</span>
              )}
            </h1>
            <p className="text-sm text-slate-500">
              <span className="rounded-full bg-purple-50 px-2 py-0.5 text-xs font-medium text-purple-700">{roleDoc.label}</span>{" "}
              <span className="font-mono text-xs text-slate-400">{roleDoc.key}</span> · {roleDoc.userCount || 0} user(s) assigned
            </p>
          </div>
        </div>
        {canUpdate && (
          <button
            onClick={handleSave}
            disabled={saving || !dirty}
            className="flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ backgroundColor: "#F48E2B" }}
          >
            <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Changes"}
          </button>
        )}
      </div>

      {!canUpdate && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          You have view-only access to roles. Only roles with Update permission for Roles &amp; Permissions can save changes.
        </div>
      )}

      <div className="mb-4">
        <label className="mb-1.5 block text-sm font-medium text-slate-700">Description</label>
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={!canUpdate}
          placeholder="What is this role for?"
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-orange-300 focus:ring-2 focus:ring-orange-200 disabled:bg-slate-50"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <p className="text-sm text-slate-600">
          <span className="font-semibold text-slate-900">{selectedCount}</span> of {allActionKeys.length} section actions selected
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => toggleAll(!allSelected)}
            disabled={!canUpdate}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${allSelected ? "border-red-200 bg-red-50 text-red-600" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
            title={allSelected ? "Deselect all permissions" : "Select all permissions"}
          >
            {allSelected ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
            {allSelected ? "Deselect all" : "Select all"}
          </button>
        </div>
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex shrink-0 items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${activeTab === tab.key ? "text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
            style={activeTab === tab.key ? { backgroundColor: "#F48E2B" } : {}}
          >
            {tab.key === "level2" && <MonitorSmartphone className="h-4 w-4" />}
            {tab.label}
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${activeTab === tab.key ? "bg-white/25 text-white" : tab.active === tab.total ? "bg-emerald-100 text-emerald-700" : tab.active > 0 ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"}`}>
              {tab.active}/{tab.total}
            </span>
          </button>
        ))}
      </div>

      {activeTab === "level2" ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-semibold text-slate-900">Level 2 Page Access — adsbuzz-ui-next</h2>
              <p className="text-sm text-slate-500">Untick a page to hide it on the Level 2 website/app for this role.</p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={unrestricted} onChange={(e) => setUnrestricted(e.target.checked)} disabled={!canUpdate} className="h-4 w-4 accent-orange-500" />
              Unrestricted (legacy — see everything)
            </label>
          </div>
          {unrestricted ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">This role can access every Level 2 page. Uncheck “Unrestricted” to pick pages individually.</p>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {(catalog.level2RouteGroups || []).map((group) => {
                const paths = group.routes.map((r) => r.path);
                const onCount = paths.filter((p) => level2Routes.includes(p)).length;
                const allOn = onCount === paths.length;
                return (
                  <div key={group.key} className="rounded-xl border border-slate-200 p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">{group.label}</h3>
                      <button
                        onClick={() => toggleRouteGroup(group.routes, !allOn)}
                        disabled={!canUpdate}
                        className="text-xs font-semibold text-orange-600 hover:underline disabled:opacity-40"
                      >
                        {allOn ? "Deselect all" : "Select all"}
                      </button>
                    </div>
                    <div className="space-y-2">
                      {group.routes.map((route) => (
                        <label key={route.path} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors ${level2Routes.includes(route.path) ? "border-orange-200 bg-orange-50/60" : "border-slate-200 bg-white"}`}>
                          <input
                            type="checkbox"
                            checked={level2Routes.includes(route.path)}
                            onChange={() => toggleRoute(route.path)}
                            disabled={!canUpdate}
                            className="h-4 w-4 accent-orange-500"
                          />
                          <span className="font-medium text-slate-800">{route.label}</span>
                          <span className="ml-auto font-mono text-xs text-slate-400">{route.path}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : activeGroup ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-semibold text-slate-900">{activeGroup.label} — Section Permissions</h2>
              <p className="text-sm text-slate-500">
                Each website/admin section has independent Read, Write, Update and Delete controls. Changes apply to both the UI and API.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => toggleGroup(activeGroup, true)}
                disabled={!canUpdate}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                Select group
              </button>
              <button
                onClick={() => toggleGroup(activeGroup, false)}
                disabled={!canUpdate}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                Clear group
              </button>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            {(activeGroup.sections || []).map((section) => {
              const keys = sectionActionKeys(section);
              const activeCount = keys.filter((permission) => selectedActions.has(permission)).length;
              const allOn = keys.length > 0 && activeCount === keys.length;
              return (
                <div key={section.key} className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900">{section.label}</h3>
                      {section.description && (
                        <p className="mt-0.5 text-xs text-slate-500">{section.description}</p>
                      )}
                      <p className="mt-1 font-mono text-[11px] text-slate-400">{section.key}</p>
                    </div>
                    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={allOn}
                        onChange={() => toggleSection(section)}
                        disabled={!canUpdate}
                        className="h-3.5 w-3.5 accent-orange-500"
                      />
                      All
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(section.actions || []).map((action) => {
                      const checked = selectedActions.has(action.permission);
                      return (
                        <label
                          key={action.permission}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${checked ? "border-orange-300 bg-orange-50/70" : "border-slate-200 bg-white hover:border-slate-300"} ${!canUpdate ? "cursor-not-allowed opacity-80" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePermission(action.permission)}
                            disabled={!canUpdate}
                            className="h-4 w-4 accent-orange-500"
                          />
                          <span>
                            <span className="block font-medium text-slate-800">
                              {SECTION_ACTION_LABELS[action.key] || action.label || action.key}
                            </span>
                            <span className="block font-mono text-[10px] text-slate-400">{action.permission}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[11px] text-slate-400">{activeCount}/{keys.length} actions selected</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {canUpdate && (
        <div className="sticky bottom-4 mt-4 flex justify-end">
          <button
            onClick={handleSave}
            disabled={saving || !dirty}
            className="flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white shadow-lg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ backgroundColor: "#F48E2B" }}
          >
            <Save className="h-4 w-4" /> {saving ? "Saving..." : dirty ? `Save Changes (${selectedCount} actions, ${unrestricted ? "unrestricted" : `${level2Routes.length} pages`})` : "No Changes"}
          </button>
        </div>
      )}
    </div>
  );
}
