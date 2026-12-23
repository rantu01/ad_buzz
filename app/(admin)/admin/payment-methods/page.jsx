"use client";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";

import { useEffect, useState, useRef } from "react";
import Swal from "sweetalert2";
import { useAdmin } from "../components/AdminProvider";
import { adminJson } from "@/lib/adminFetch";
import { hasSectionPermission } from "@/lib/permissions";
import { Plus, X, Trash2, Edit3, Users, Check, Building2, Smartphone, Search, CreditCard } from "lucide-react";
import Pagination from "@/app/Component/Pagination";

const ITEMS_PER_PAGE = 20;

const WALLET_OPTIONS = ["Nagad", "BKash", "Rocket", "Upay", "Cellfin"];
const ACCOUNT_TYPE_OPTIONS = ["Personal", "Merchant"];
const CRYPTO_NETWORK_OPTIONS = ["BSC (BEP20)", "TRX Tron (TRC20)", "ETH Ethereum (ERC20)", "POL Polygon POS"];
const CRYPTO_CURRENCY_OPTIONS = ["USDT"];

export default function PaymentMethodsPage() {
  const { profile, access } = useAdmin();
  const role = profile?.role || "customer";

  // Page visibility: require payment_methods_read
  if (!hasSectionPermission(role, "payment_methods", "read", access?.permissions)) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <p className="text-lg font-semibold text-slate-700">Access Denied</p>
          <p className="mt-2 text-sm text-slate-500">You do not have permission to view Payment Methods.</p>
        </div>
      </div>
    );
  }

  const canCreate = hasSectionPermission(role, "payment_methods", "create", access?.permissions);
  const canUpdate = hasSectionPermission(role, "payment_methods", "update", access?.permissions);
  const canDelete = hasSectionPermission(role, "payment_methods", "delete", access?.permissions);

  const [methods, setMethods] = useState([]);
  const [users, setUsers] = useState(null); // lazy: fetched only when assigning
  const [usersLoading, setUsersLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(null);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [methodType, setMethodType] = useState("bank");
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const fileInputRef = useRef(null);

  const [form, setForm] = useState({
    bankName: "",
    accountName: "",
    accountNumber: "",
    branch: "",
    referenceId: "",
    logo: "",
    walletName: "",
    walletNo: "",
    accountType: "",
    paymentInstructions: "",
    walletLogo: "",
    network: "",
    currency: "",
    address: "",
  });

  const activeColor = "#F48E2B";

  // Request deduplication: prevents duplicate in-flight fetches when
  // multiple effects trigger simultaneously.
  const inflightRef = useRef(null);

  const loadMethods = async () => {
    if (inflightRef.current) return inflightRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const promise = adminJson("/api/admin/payment-methods", { cache: "no-store" }).then(async ({ ok, data }) => {
        if (!ok || !data.success) throw new Error(data.message || "Failed to load payment methods.");
        return data;
      });
      inflightRef.current = promise;
      const methodsData = await promise;
      setMethods(methodsData.methods || []);
    } catch (err) {
      console.error(err);
      setLoadError("Couldn't load payment methods. Check your connection and try again.");
    } finally {
      inflightRef.current = null;
      setLoading(false);
    }
  };

  // Users are only needed for assignment: fetch once, on demand, so the
  // page doesn't download the user directory on every visit/save/delete.
  // A failed attempt leaves the cache empty so reopening retries.
  const ensureUsers = async () => {
    if (users !== null || usersLoading) return;
    setUsersLoading(true);
    try {
      // Use scope=options for minimal user list (cross-section lookup allowed for payment_methods_update)
      const { ok, data } = await adminJson("/api/admin/users?scope=options");
      setUsers(ok && data.success ? data.users || [] : null);
    } catch (err) {
      console.error(err);
      setUsers(null);
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    queueMicrotask(loadMethods);
  }, []);

  function toBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
    });
  }

  function resetForm() {
    setForm({
      bankName: "", accountName: "", accountNumber: "", branch: "",
      referenceId: "", logo: "",
      walletName: "", walletNo: "", accountType: "", paymentInstructions: "", walletLogo: "",
      network: "", currency: "", address: "",
    });
    setLogoFile(null);
    setLogoPreview(null);
    setEditing(null);
    setMethodType("bank");
  }

  async function handleSave(e) {
    e.preventDefault();

    if (methodType === "mobile-banking") {
      if (!form.walletName || !form.walletNo || !form.accountType) {
        Swal.fire("Required", "Please fill in Wallet Name, Wallet No, and Account Type.", "warning");
        return;
      }
    } else if (methodType === "crypto-wallet") {
      if (!form.network || !form.currency || !form.address) {
        Swal.fire("Required", "Please fill in Network, Currency, and Address.", "warning");
        return;
      }
    } else {
      if (!form.bankName.trim() || !form.accountName.trim() || !form.accountNumber.trim() || !form.branch.trim()) {
        Swal.fire("Required", "Please fill in all required fields.", "warning");
        return;
      }
    }

    setSaving(true);
    try {
      const payload = editing ? { id: editing, ...form, type: methodType } : { ...form, type: methodType };
      if (logoFile) {
        const base64 = await toBase64(logoFile);
        if (methodType === "mobile-banking") {
          payload.walletLogo = base64;
        } else if (methodType === "crypto-wallet") {
          payload.walletLogo = base64;
        } else {
          payload.logo = base64;
        }
      }
      const url = "/api/admin/payment-methods";
      const method = editing ? "PUT" : "POST";
      const { ok, data } = await adminJson(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!ok || !data.success) throw new Error(data.message || "Failed to save.");
      Swal.fire({ icon: "success", title: editing ? "Updated" : "Added", timer: 1500, showConfirmButton: false });
      setShowAddModal(false);
      resetForm();
      // Patch the saved row in place (POST/PUT return it); no refetch.
      if (data.method?._id) {
        setMethods((prev) => {
          const id = String(data.method._id);
          if (prev.some((m) => String(m._id) === id)) {
            return prev.map((m) => (String(m._id) === id ? { ...m, ...data.method } : m));
          }
          return [data.method, ...prev];
        });
      } else {
        loadMethods();
      }
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    const result = await Swal.fire({
      title: "Remove payment method?",
      text: "This action cannot be undone.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      confirmButtonText: "Remove",
      cancelButtonText: "Cancel",
    });
    if (!result.isConfirmed) return;
    try {
      const { ok, data } = await adminJson(`/api/admin/payment-methods?id=${id}`, { method: "DELETE" });
      if (!ok || !data.success) throw new Error(data.message || "Failed to delete.");
      Swal.fire({ icon: "success", title: "Removed", timer: 1500, showConfirmButton: false });
      setMethods((prev) => prev.filter((m) => String(m._id) !== String(id)));
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  }

  async function openEdit(method) {
    const isMobile = method.type === "mobile-banking";
    const isCrypto = method.type === "crypto-wallet";
    setMethodType(isMobile ? "mobile-banking" : isCrypto ? "crypto-wallet" : "bank");

    if (isMobile) {
      setForm({
        ...form,
        walletName: method.walletName || "",
        walletNo: method.walletNo || "",
        accountType: method.accountType || "",
        paymentInstructions: method.paymentInstructions || "",
        referenceId: method.referenceId || "",
        walletLogo: method.walletLogo || "",
      });
      setLogoPreview(method.walletLogo || null);
    } else if (isCrypto) {
      setForm({
        ...form,
        network: method.network || "",
        currency: method.currency || "",
        address: method.address || "",
        paymentInstructions: method.paymentInstructions || "",
        referenceId: method.referenceId || "",
        walletLogo: method.walletLogo || "",
      });
      setLogoPreview(method.walletLogo || null);
    } else {
      setForm({
        ...form,
        bankName: method.bankName || "",
        accountName: method.accountName || "",
        accountNumber: method.accountNumber || "",
        branch: method.branch || "",
        referenceId: method.referenceId || "",
        logo: method.logo || "",
      });
      setLogoPreview(method.logo || null);
    }
    setLogoFile(null);
    setEditing(method._id);
    setShowAddModal(true);

    // The list intentionally omits potentially large logos. Load the full
    // document only for the method the admin chose to edit.
    try {
      const { ok, data } = await adminJson(`/api/admin/payment-methods?id=${encodeURIComponent(method._id)}`);
      if (!ok || !data.success) throw new Error(data.message || "Failed to load payment method.");
      const fullMethod = data.method;
      const logo = fullMethod.type === "mobile-banking" ? fullMethod.walletLogo : fullMethod.type === "crypto-wallet" ? fullMethod.walletLogo : fullMethod.logo;
      setLogoPreview(logo || null);
      setForm((current) => {
        const base = { ...current };
        if (fullMethod.type === "mobile-banking") {
          return {
            ...base,
            walletLogo: fullMethod.walletLogo || "",
            paymentInstructions: fullMethod.paymentInstructions || "",
          };
        }
        if (fullMethod.type === "crypto-wallet") {
          return {
            ...base,
            walletLogo: fullMethod.walletLogo || "",
            network: fullMethod.network || "",
            currency: fullMethod.currency || "",
            address: fullMethod.address || "",
            paymentInstructions: fullMethod.paymentInstructions || "",
          };
        }
        return {
          ...base,
          logo: fullMethod.logo || "",
        };
      });
    } catch (err) {
      console.error(err);
      Swal.fire("Error", "Couldn't load the payment method details. Please try again.", "error");
    }
  }

  function openAssign(method) {
    setShowAssignModal(method._id);
    ensureUsers();
  }

  async function handleAssign(methodId, uids) {
    try {
      const { ok, data } = await adminJson("/api/admin/payment-methods/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ methodId, uids }),
      });
      if (!ok || !data.success) throw new Error(data.message || "Failed to assign.");
      Swal.fire({ icon: "success", title: "Assigned", timer: 1500, showConfirmButton: false });
      setShowAssignModal(null);
      // Patch the assigned row's count in place (no user re-download).
      setMethods((prev) => prev.map((m) => (String(m._id) === String(methodId) ? { ...m, assignedUids: uids } : m)));
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  }

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const bankMethods = methods.filter((m) => m.type !== "mobile-banking");
  const mobileMethods = methods.filter((m) => m.type === "mobile-banking");
  const totalPages = Math.ceil(methods.length / ITEMS_PER_PAGE);
  const paginatedMethods = methods.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const paginatedBankMethods = paginatedMethods.filter((m) => m.type !== "mobile-banking");
  const paginatedMobileMethods = paginatedMethods.filter((m) => m.type === "mobile-banking");

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-semibold">Payment Gateways</h1>
          <p className="text-sm text-slate-500 mt-0.5">{methods.length} total methods</p>
        </div>
        {canCreate && (
          <button onClick={() => { resetForm(); setShowAddModal(true); }}
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
            style={{ backgroundColor: activeColor }}>
            <Plus className="h-4 w-4" /> Add Payment Method
          </button>
        )}
      </div>

      {loading ? (
        <PaymentMethodsSkeleton />
      ) : loadError ? (
        <div className="rounded-2xl border border-red-100 bg-red-50 p-8 text-center" role="alert">
          <p className="font-semibold text-red-800">{loadError}</p>
          <button
            type="button"
            onClick={loadMethods}
            className="mt-4 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            Try again
          </button>
        </div>
      ) : methods.length ? (
        <div>
          {paginatedBankMethods.length > 0 && (
            <div className="mb-8">
              <h2 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
                <Building2 size={20} /> Bank Accounts
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {paginatedBankMethods.map((method) => renderCard(method, openEdit, openAssign, handleDelete, canUpdate, canDelete))}
              </div>
            </div>
          )}

          {paginatedMobileMethods.length > 0 && (
            <div className="mb-8">
              <h2 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
                <Smartphone size={20} /> Mobile Banking
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {paginatedMobileMethods.map((method) => renderCard(method, openEdit, openAssign, handleDelete, canUpdate, canDelete))}
              </div>
            </div>
          )}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 shadow-sm text-center">
          <p className="text-lg font-semibold text-slate-700">No payment methods yet</p>
          <p className="mt-1 text-sm text-slate-500">Create payment methods and assign them to users</p>
          {canCreate && (
            <button onClick={() => { resetForm(); setShowAddModal(true); }}
              className="mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
              style={{ backgroundColor: activeColor }}>
              <Plus className="h-4 w-4" /> Add Your First Method
            </button>
          )}
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl border border-slate-200">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{editing ? "Edit" : "Add"} Payment Method</h3>
              <button onClick={() => { setShowAddModal(false); resetForm(); }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-3 mb-6">
              <button type="button" onClick={() => { if (!editing) setMethodType("bank"); }}
                className={`flex-1 flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-sm font-medium transition ${methodType === "bank" ? "border-[#F48E2B] bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <Building2 size={18} /> Bank
              </button>
              <button type="button" onClick={() => { if (!editing) setMethodType("mobile-banking"); }}
                className={`flex-1 flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-sm font-medium transition ${methodType === "mobile-banking" ? "border-[#F48E2B] bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <Smartphone size={18} /> Mobile Banking
              </button>
              <button type="button" onClick={() => { if (!editing) setMethodType("crypto-wallet"); }}
                className={`flex-1 flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-sm font-medium transition ${methodType === "crypto-wallet" ? "border-[#F48E2B] bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <CreditCard size={18} /> Crypto Wallet
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {methodType === "mobile-banking" ? (
                <>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Wallet Name *</label>
                    <select value={form.walletName} onChange={(e) => setForm((p) => ({ ...p, walletName: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary">
                      <option value="">Select wallet</option>
                      {WALLET_OPTIONS.map((w) => <option key={w} value={w}>{w}</option>)}
                    </select>
                  </div>
                  <InputField label="Wallet No *" value={form.walletNo} onChange={(v) => setForm((p) => ({ ...p, walletNo: v }))} placeholder="e.g. 01XXXXXXXXX" />
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Account Type *</label>
                    <select value={form.accountType} onChange={(e) => setForm((p) => ({ ...p, accountType: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary">
                      <option value="">Select account type</option>
                      {ACCOUNT_TYPE_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Payment Instructions</label>
                    <textarea value={form.paymentInstructions} onChange={(e) => setForm((p) => ({ ...p, paymentInstructions: e.target.value }))} rows={3} placeholder="Optional instructions"
                      className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary" />
                  </div>
                  <InputField label="Reference ID" value={form.referenceId} onChange={(v) => setForm((p) => ({ ...p, referenceId: v }))} placeholder="Optional" />
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Wallet Logo</label>
                    <input ref={fileInputRef} type="file" accept="image/*" onChange={(e) => {
                      const file = e.target.files[0];
                      if (!file) return;
                      setLogoFile(file);
                      setLogoPreview(URL.createObjectURL(file));
                    }} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-orange-50 file:text-orange-700 file:font-medium" />
                    {logoPreview && (
                      <div className="mt-2 flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={logoPreview} alt="Logo preview" className="h-10 w-auto rounded-lg border border-slate-200" />
                        <button type="button" onClick={() => { setLogoFile(null); setLogoPreview(null); if (fileInputRef.current) fileInputRef.current.value = ""; setForm((p) => ({ ...p, walletLogo: "" })); }} className="text-xs text-red-600 underline hover:no-underline">Remove</button>
                      </div>
                    )}
                  </div>
                </>
              ) : methodType === "crypto-wallet" ? (
                <>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Select Network *</label>
                    <select value={form.network} onChange={(e) => setForm((p) => ({ ...p, network: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary">
                      <option value="">Select network</option>
                      {CRYPTO_NETWORK_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Select Currency *</label>
                    <select value={form.currency} onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary">
                      <option value="">Select currency</option>
                      {CRYPTO_CURRENCY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <InputField label="Address *" value={form.address} onChange={(v) => setForm((p) => ({ ...p, address: v }))} placeholder="e.g. 0x1234abcd..." />
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Payment Instructions</label>
                    <textarea value={form.paymentInstructions} onChange={(e) => setForm((p) => ({ ...p, paymentInstructions: e.target.value }))} rows={3} placeholder="Optional instructions"
                      className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary" />
                  </div>
                  <InputField label="Reference ID" value={form.referenceId} onChange={(v) => setForm((p) => ({ ...p, referenceId: v }))} placeholder="Optional" />
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Wallet Logo</label>
                    <input ref={fileInputRef} type="file" accept="image/*" onChange={(e) => {
                      const file = e.target.files[0];
                      if (!file) return;
                      setLogoFile(file);
                      setLogoPreview(URL.createObjectURL(file));
                    }} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-orange-50 file:text-orange-700 file:font-medium" />
                    {logoPreview && (
                      <div className="mt-2 flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={logoPreview} alt="Logo preview" className="h-10 w-auto rounded-lg border border-slate-200" />
                        <button type="button" onClick={() => { setLogoFile(null); setLogoPreview(null); if (fileInputRef.current) fileInputRef.current.value = ""; setForm((p) => ({ ...p, walletLogo: "" })); }} className="text-xs text-red-600 underline hover:no-underline">Remove</button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <InputField label="Bank Name *" value={form.bankName} onChange={(v) => setForm((p) => ({ ...p, bankName: v }))} placeholder="e.g. Eastern Bank PLC" />
                  <InputField label="Account Name *" value={form.accountName} onChange={(v) => setForm((p) => ({ ...p, accountName: v }))} placeholder="e.g. Md. Razu Ahmed" />
                  <InputField label="Account Number *" value={form.accountNumber} onChange={(v) => setForm((p) => ({ ...p, accountNumber: v }))} placeholder="e.g. 1502200001234" />
                  <InputField label="Branch *" value={form.branch} onChange={(v) => setForm((p) => ({ ...p, branch: v }))} placeholder="e.g. Gulshan Branch, Dhaka" />
                  <InputField label="Reference ID" value={form.referenceId} onChange={(v) => setForm((p) => ({ ...p, referenceId: v }))} placeholder="Optional" />
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Bank Logo</label>
                    <input ref={fileInputRef} type="file" accept="image/*" onChange={(e) => {
                      const file = e.target.files[0];
                      if (!file) return;
                      setLogoFile(file);
                      setLogoPreview(URL.createObjectURL(file));
                    }} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-orange-50 file:text-orange-700 file:font-medium" />
                    {logoPreview && (
                      <div className="mt-2 flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={logoPreview} alt="Logo preview" className="h-10 w-auto rounded-lg border border-slate-200" />
                        <button type="button" onClick={() => { setLogoFile(null); setLogoPreview(null); if (fileInputRef.current) fileInputRef.current.value = ""; setForm((p) => ({ ...p, logo: "" })); }} className="text-xs text-red-600 underline hover:no-underline">Remove</button>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setShowAddModal(false); resetForm(); }}
                  className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={saving}
                  className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity disabled:opacity-50 hover:opacity-90"
                  style={{ backgroundColor: activeColor }}>{saving ? "Saving..." : editing ? "Update" : "Save"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAssignModal && (
        <AssignModal
          methodId={showAssignModal}
          methods={methods}
          users={users}
          usersLoading={usersLoading}
          onAssign={handleAssign}
          onClose={() => setShowAssignModal(null)}
          activeColor={activeColor}
        />
      )}
    </div>
  );
}

function renderCard(method, openEdit, openAssign, handleDelete, canUpdate, canDelete) {
  const isMobile = method.type === "mobile-banking";
  const isCrypto = method.type === "crypto-wallet";
  const logo = isMobile ? method.walletLogo : isCrypto ? method.walletLogo : method.logo;
  const name = isMobile ? method.walletName : isCrypto ? `Crypto Wallet (${method.network})` : method.bankName;

  return (
    <div key={method._id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl overflow-hidden"
          style={{ backgroundColor: method.color || "#135B9A" }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={name} className="h-full w-full object-cover" />
          ) : (
            <span className="text-sm font-bold text-white">{(method.shortCode || name || "").slice(0, 3).toUpperCase()}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-slate-900">{name}</h3>
          <p className="text-xs text-slate-500">{method.shortCode || ""}</p>
        </div>
        <div className="flex gap-1">
          {canUpdate && (
            <button onClick={() => openEdit(method)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Edit">
              <Edit3 className="h-4 w-4" />
            </button>
          )}
          {canUpdate && (
            <button onClick={() => openAssign(method)} className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600" title="Assign">
              <Users className="h-4 w-4" />
            </button>
          )}
          {canDelete && (
            <button onClick={() => handleDelete(method._id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500" title="Delete">
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      <div className="space-y-2.5 border-t border-slate-100 pt-4">
        {isMobile ? (
          <>
            <Row label="Wallet No" value={method.walletNo} />
            <Row label="Account Type" value={method.accountType} />
            {method.paymentInstructions && <Row label="Instructions" value={method.paymentInstructions} />}
          </>
        ) : isCrypto ? (
          <>
            <Row label="Network" value={method.network} />
            <Row label="Currency" value={method.currency} />
            <Row label="Address" value={method.address} />
            {method.paymentInstructions && <Row label="Instructions" value={method.paymentInstructions} />}
          </>
        ) : (
          <>
            <Row label="Account Name" value={method.accountName} />
            <Row label="Account Number" value={method.accountNumber} />
            <Row label="Branch" value={method.branch} />
          </>
        )}
        {method.referenceId && <Row label="Reference ID" value={method.referenceId} highlight />}
        <Row label="Assigned Users" value={`${(method.assignedUids || []).length} users`} />
      </div>
    </div>
  );
}

function PaymentMethodsSkeleton() {
  return (
    <div aria-label="Loading payment methods" className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-slate-200" />
            <div className="space-y-2">
              <div className="h-3 w-28 rounded bg-slate-200" />
              <div className="h-2.5 w-16 rounded bg-slate-100" />
            </div>
          </div>
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="h-3 w-full rounded bg-slate-100" />
            <div className="h-3 w-4/5 rounded bg-slate-100" />
            <div className="h-3 w-3/5 rounded bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

function AssignModal({ methodId, methods, users, usersLoading, onAssign, onClose, activeColor }) {
  const method = methods.find((m) => m._id === methodId);
  const currentUids = method?.assignedUids || [];
  const [selectedUids, setSelectedUids] = useState([...currentUids]);
  const [search, setSearch] = useState("");
  const userList = Array.isArray(users) ? users : [];

  const isMobile = method?.type === "mobile-banking";
  const displayName = isMobile ? method?.walletName : method?.bankName;
  const displaySub = isMobile ? method?.walletNo : method?.accountNumber;

  function toggleUid(uid) {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((u) => u !== uid) : [...prev, uid]
    );
  }

  const filteredUsers = userList.filter((user) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      user.displayName?.toLowerCase().includes(q) ||
      user.email?.toLowerCase().includes(q) ||
      user.uid?.toLowerCase().includes(q)
    );
  });

  function selectAllFiltered() {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      filteredUsers.forEach((u) => next.add(u.uid));
      return [...next];
    });
  }

  function clearAll() {
    setSelectedUids([]);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl border border-slate-200 max-h-[80vh] flex flex-col">
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">Assign Users</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>
        {method && (
          <p className="text-sm text-slate-600 mb-4">
            Assigning: <span className="font-semibold">{displayName} - {displaySub}</span>
          </p>
        )}
        <div className="mb-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, email, or UID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/30"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
          <span>
            {filteredUsers.length} of {userList.length} users
            {selectedUids.length > 0 && (
              <span className="ml-1 font-medium text-emerald-600">• {selectedUids.length} selected</span>
            )}
          </span>
          <div className="flex gap-2">
            <button onClick={selectAllFiltered} disabled={!filteredUsers.length}
              className="font-medium text-blue-600 hover:text-blue-700 disabled:opacity-40">
              Select all
            </button>
            <button onClick={clearAll} disabled={!selectedUids.length}
              className="font-medium text-slate-500 hover:text-slate-700 disabled:opacity-40">
              Clear
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto space-y-2 mb-4">
          {filteredUsers.length ? filteredUsers.map((user) => (
            <label
              key={user.uid}
              className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                selectedUids.includes(user.uid) ? "border-emerald-400 bg-emerald-50" : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <div className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-white ${
                selectedUids.includes(user.uid) ? "bg-emerald-600" : "bg-slate-300"
              }`}>
                {selectedUids.includes(user.uid) ? <Check className="h-4 w-4" /> : (user.displayName || user.email || "?").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <HighlightedName name={user.displayName || user.email || user.uid} className="text-[13px] leading-5" />
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
              <input type="checkbox" className="sr-only" checked={selectedUids.includes(user.uid)}
                onChange={() => toggleUid(user.uid)} />
            </label>
          )) : (
            <p className="py-8 text-center text-sm text-slate-400">
              {usersLoading ? "Loading users..." : userList.length ? `No users found for "${search}"` : "No users available"}
            </p>
          )}
        </div>
        <div className="flex gap-3 pt-2 border-t border-slate-200">
          <button onClick={onClose} className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Cancel</button>
          <button onClick={() => onAssign(methodId, selectedUids)}
            className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
            style={{ backgroundColor: activeColor }}>
            Assign to {selectedUids.length} users
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, highlight = false }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="shrink-0 text-slate-500">{label}:</span>
      <span className={`truncate font-medium ${highlight ? "text-amber-600" : "text-slate-900"}`}>{value}</span>
    </div>
  );
}

function InputField({ label, value, onChange, placeholder }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
      <input type="text" required={label.includes("*")} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary" />
    </div>
  );
}