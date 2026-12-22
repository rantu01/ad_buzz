"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { ChevronRight, DollarSign, Info, Check, ArrowLeft, Upload, Copy } from "lucide-react";
import Swal from "sweetalert2";
import { useUserCurrency } from "../components/UserCurrencyProvider";
import {
  formatAmount,
  formatRate,
  formatUsd,
  getCryptoWalletAccounts,
  isCryptoWalletAccount,
  usdToUsdt,
  usdtToUsd,
} from "@/lib/currency";

const MIN_DEPOSIT_BDT = 1000;
const MIN_DEPOSIT_USDT = 10;

export default function DepositsPage() {
  const { user, loading: authLoading } = useAuth();
  const settings = useSettings();
  const activeColor = settings?.secondaryColor || "#F48E2B";
  const defaultDollarRate = settings?.dollarRate || 129;
  const uid = user?.uid;
  const {
    dashboard,
    isLoading: currencyLoading,
    isGlobal,
    usdtRate,
    conversionLabel,
    refetch: refetchDashboard,
  } = useUserCurrency();
  const userDollarRate = dashboard?.dollarRate || null;
  const balance = Number(dashboard?.availableBalance || 0);
  const isLoadingBalance = currencyLoading;

  const bankAccountsQuery = useQuery({
    queryKey: ["user", "bank-accounts", uid],
    queryFn: async () => {
      const res = await fetch(`/api/user/bank-accounts?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (data.success) return data.accounts || [];
      return [];
    },
    enabled: Boolean(uid),
  });
  const allBankAccounts = bankAccountsQuery.data || [];
  const bankAccounts = isGlobal ? getCryptoWalletAccounts(allBankAccounts) : allBankAccounts;
  const loadingAccounts = bankAccountsQuery.isLoading;

  const [currentStep, setCurrentStep] = useState(1);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [amountBDT, setAmountBDT] = useState("");
  const [amountUSDT, setAmountUSDT] = useState("");
  const [transactionRef, setTransactionRef] = useState("");
  const [screenshot, setScreenshot] = useState(null);
  const [screenshotPreview, setScreenshotPreview] = useState("");

  const effectiveRate = userDollarRate || defaultDollarRate;
  const creditedUSD = amountBDT && !isNaN(parseFloat(amountBDT))
    ? (parseFloat(amountBDT) * (1 / effectiveRate)).toFixed(2)
    : "0.00";
  const creditedUSDGlobal =
    amountUSDT && !isNaN(parseFloat(amountUSDT))
      ? usdtToUsd(parseFloat(amountUSDT), usdtRate).toFixed(2)
      : "0.00";

  function resetAll() {
    setCurrentStep(1);
    setSelectedAccount(null);
    setAmountBDT("");
    setAmountUSDT("");
    setTransactionRef("");
    setScreenshot(null);
    setScreenshotPreview("");
  }

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  function toBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
    });
  }

  function goToNextStep() {
    if (isGlobal) {
      const usdt = parseFloat(amountUSDT);
      if (!usdt || isNaN(usdt) || usdt <= 0) {
        Swal.fire("Required", "Please enter a valid deposit amount in USDT.", "warning");
        return;
      }
      if (usdt < MIN_DEPOSIT_USDT) {
        Swal.fire("Minimum Amount", `Minimum deposit amount is ${MIN_DEPOSIT_USDT.toLocaleString()} USDT. Please enter ${MIN_DEPOSIT_USDT.toLocaleString()} USDT or more.`, "warning");
        return;
      }
    } else {
      const bdt = parseFloat(amountBDT);
      if (!bdt || isNaN(bdt) || bdt <= 0) {
        Swal.fire("Required", "Please enter a valid deposit amount in BDT.", "warning");
        return;
      }
      if (bdt < MIN_DEPOSIT_BDT) {
        Swal.fire("Minimum Amount", `Minimum deposit amount is ${MIN_DEPOSIT_BDT.toLocaleString()} BDT. Please enter ${MIN_DEPOSIT_BDT.toLocaleString()} BDT or more.`, "warning");
        return;
      }
    }
    if (!transactionRef.trim()) {
      Swal.fire("Required", "Please enter the transaction reference number.", "warning");
      return;
    }
    if (!screenshot) {
      Swal.fire("Required", "Please upload a payment screenshot.", "warning");
      return;
    }
    setCurrentStep(3);
  }

  async function handleSubmit() {
    if (isGlobal) {
      const usdtCheck = parseFloat(amountUSDT);
      if (!usdtCheck || isNaN(usdtCheck) || usdtCheck < MIN_DEPOSIT_USDT) {
        Swal.fire("Minimum Amount", `Minimum deposit amount is ${MIN_DEPOSIT_USDT.toLocaleString()} USDT.`, "warning");
        return;
      }
    } else {
      const bdtCheck = parseFloat(amountBDT);
      if (!bdtCheck || isNaN(bdtCheck) || bdtCheck < MIN_DEPOSIT_BDT) {
        Swal.fire("Minimum Amount", `Minimum deposit amount is ${MIN_DEPOSIT_BDT.toLocaleString()} BDT.`, "warning");
        return;
      }
    }
    if (!screenshot) {
      Swal.fire("Required", "Please upload a payment screenshot.", "warning");
      setCurrentStep(2);
      return;
    }
    setSubmitting(true);
    try {
      const screenshotBase64 = screenshot ? await toBase64(screenshot) : null;
      const payload = isGlobal
        ? {
            uid: user.uid,
            email: user.email,
            amountUSDT: parseFloat(amountUSDT),
            currency: "USDT",
            network: selectedAccount.network || selectedAccount.currency || "USDT",
            account: selectedAccount.address,
            transactionRef: transactionRef.trim(),
            paymentMethod:
              selectedAccount.name || `Crypto Wallet (${selectedAccount.network || "USDT"})`,
            screenshot: screenshotBase64,
          }
        : {
            uid: user.uid,
            email: user.email,
            amount: creditedUSD,
            amountBDT: parseFloat(amountBDT),
            account: selectedAccount.type === "mobile-banking" ? selectedAccount.walletNo : selectedAccount.accountNumber,
            transactionRef: transactionRef.trim(),
            creditedUSD,
            paymentMethod: selectedAccount.type === "mobile-banking" ? selectedAccount.walletName : selectedAccount.bankName,
            screenshot: screenshotBase64,
          };
      const res = await fetch("/api/user/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to submit deposit.");

      await Swal.fire({
        icon: "success",
        title: "Deposit Submitted",
        text: "Your deposit request has been sent to admin for approval.",
        timer: 2000,
        showConfirmButton: false,
      });

      resetAll();
      refetchDashboard?.();
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSubmitting(false);
    }
  }



  const steps = [
    { number: 1, label: "Select Method" },
    { number: 2, label: "Payment Details" },
    { number: 3, label: "Review & Submit" },
  ];

  if (authLoading || (currencyLoading && !dashboard)) return <div className="max-w-7xl mx-auto px-4 py-10 text-slate-600 font-medium">Loading...</div>;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-8">
        {/* <p className="text-sm text-slate-500 font-medium uppercase tracking-wider">Payments</p> */}
        <h1 className="text-3xl font-bold text-slate-900 mt-0.5">Add Funds</h1>
        <p className="text-sm text-slate-600 mt-1">Funds to your Wallet using your preferred payment method.</p>
      </div>

      <div className="mb-8">
        <div className="flex items-center justify-start gap-0 max-sm:overflow-x-auto">
          {steps.map((step, index) => (
            <div key={step.number} className="flex items-center">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold transition-colors ${
                    currentStep === step.number ? "text-white shadow-sm" : currentStep > step.number ? "text-white" : "bg-slate-200 text-slate-500"
                  }`}
                  style={currentStep >= step.number ? { backgroundColor: activeColor } : {}}
                >
                  {currentStep > step.number ? <Check className="h-4 w-4" /> : step.number}
                </div>
                <span className={`text-sm font-medium ${currentStep >= step.number ? "text-slate-900" : "text-slate-400"}`}>
                  {step.label}
                </span>
              </div>
              {index < steps.length - 1 && (
                <ChevronRight className="mx-5 h-5 w-5 text-slate-300" />
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50">
              <DollarSign className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Available Wallet Balance</p>
              {isLoadingBalance ? (
                <div className="mt-1 h-6 w-28 animate-pulse rounded bg-slate-200" />
              ) : isGlobal ? (
                <>
                  <p className="text-xl font-bold text-slate-900">
                    {formatAmount(usdToUsdt(balance, usdtRate))} USDT
                  </p>
                  <p className="text-xs text-slate-500">
                    ≈ {formatUsd(balance)} USD
                  </p>
                </>
              ) : (
                <p className="text-xl font-bold text-slate-900">${formatMoney(balance)} USD</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-2.5">
            <Info className="h-4 w-4 shrink-0 text-amber-500" />
            <span className="text-sm text-amber-800">
              {isGlobal ? (
                <>Conversion rate: <span className="font-semibold">{conversionLabel}</span></>
              ) : (
                <>Your conversion rate: <span className="font-semibold">{effectiveRate} BDT</span> = <span className="font-semibold">1 USD</span></>
              )}
            </span>
          </div>
        </div>
      </div>

      {currentStep === 1 && (
        <Step1SelectMethod
          bankAccounts={bankAccounts}
          loadingAccounts={loadingAccounts}
          selectedAccount={selectedAccount}
          onSelect={setSelectedAccount}
          onContinue={() => { if (selectedAccount) setCurrentStep(2); else Swal.fire("Required", isGlobal ? "Please select a crypto wallet first." : "Please select a bank account first.", "warning"); }}
          activeColor={activeColor}
          isGlobal={isGlobal}
        />
      )}

      {currentStep === 2 && selectedAccount && (
        isGlobal ? (
          <Step2CryptoDetails
            wallet={selectedAccount}
            amountUSDT={amountUSDT}
            setAmountUSDT={setAmountUSDT}
            creditedUSD={creditedUSDGlobal}
            usdtRate={usdtRate}
            conversionLabel={conversionLabel}
            transactionRef={transactionRef}
            setTransactionRef={setTransactionRef}
            screenshot={screenshot}
            screenshotPreview={screenshotPreview}
            setScreenshot={setScreenshot}
            setScreenshotPreview={setScreenshotPreview}
            onBack={() => setCurrentStep(1)}
            onContinue={goToNextStep}
            activeColor={activeColor}
          />
        ) : (
          <Step2PaymentDetails
            bank={selectedAccount}
            amountBDT={amountBDT}
            setAmountBDT={setAmountBDT}
            creditedUSD={creditedUSD}
            transactionRef={transactionRef}
            setTransactionRef={setTransactionRef}
            screenshot={screenshot}
            screenshotPreview={screenshotPreview}
            setScreenshot={setScreenshot}
            setScreenshotPreview={setScreenshotPreview}
            onBack={() => setCurrentStep(1)}
            onContinue={goToNextStep}
            activeColor={activeColor}
          />
        )
      )}

      {currentStep === 3 && selectedAccount && (
        isGlobal ? (
          <Step3CryptoReview
            wallet={selectedAccount}
            amountUSDT={amountUSDT}
            creditedUSD={creditedUSDGlobal}
            transactionRef={transactionRef}
            screenshotPreview={screenshotPreview}
            onBack={() => setCurrentStep(2)}
            onSubmit={handleSubmit}
            submitting={submitting}
            activeColor={activeColor}
            usdtRate={usdtRate}
            conversionLabel={conversionLabel}
          />
        ) : (
          <Step3ReviewSubmit
            bank={selectedAccount}
            amountBDT={amountBDT}
            creditedUSD={creditedUSD}
            transactionRef={transactionRef}
            screenshotPreview={screenshotPreview}
            onBack={() => setCurrentStep(2)}
            onSubmit={handleSubmit}
            submitting={submitting}
            activeColor={activeColor}
            dollarRate={effectiveRate}
          />
        )
      )}


    </div>
  );
}

function Step1SelectMethod({ bankAccounts, loadingAccounts, selectedAccount, onSelect, onContinue, activeColor, isGlobal = false }) {
  return (
    <>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-slate-900">Select Payment Method</h2>
        <p className="mt-1 text-sm text-slate-600">
          {isGlobal
            ? "Choose a USDT crypto wallet to top up your balance"
            : "Choose a payment method to top up your balance"}
        </p>
      </div>

      {loadingAccounts ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center gap-3"><div className="h-12 w-12 rounded-xl bg-slate-200" /><div className="flex-1 space-y-2"><div className="h-4 w-3/4 rounded bg-slate-200" /><div className="h-3 w-1/4 rounded bg-slate-200" /></div></div>
              <div className="space-y-3">{Array.from({ length: 4 }).map((_, j) => (<div key={j} className="h-4 w-full rounded bg-slate-200" />))}</div>
              <div className="mt-5 h-11 w-full rounded-xl bg-slate-200" />
            </div>
          ))}
        </div>
      ) : bankAccounts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 shadow-sm text-center">
          <DollarSign className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="text-lg font-semibold text-slate-700">No payment methods available</p>
          <p className="mt-1 text-sm text-slate-500">
            {isGlobal
              ? "Contact admin to assign a USDT crypto wallet to your account"
              : "Contact admin to assign payment methods to your account"}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {bankAccounts.map((bank) => {
              const isSelected = selectedAccount?._id === bank._id;
              return isGlobal && isCryptoWalletAccount(bank) ? (
                <CryptoWalletCard
                  key={bank._id}
                  wallet={bank}
                  isSelected={isSelected}
                  onSelect={() => onSelect(bank)}
                  activeColor={activeColor}
                />
              ) : (
                <BankCard
                  key={bank._id}
                  bank={bank}
                  isSelected={isSelected}
                  onSelect={() => onSelect(bank)}
                  activeColor={activeColor}
                />
              );
            })}
          </div>
          <div className="mt-8 flex justify-center">
            <button onClick={onContinue} disabled={!selectedAccount} className="flex items-center gap-2 rounded-xl px-8 py-3 text-sm font-semibold text-white shadow-sm transition-opacity disabled:opacity-40 hover:opacity-90" style={{ backgroundColor: activeColor }}>
              Continue to Payment Details <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </>
      )}
    </>
  );
}

function Step2PaymentDetails({ bank, amountBDT, setAmountBDT, creditedUSD, transactionRef, setTransactionRef, screenshot, screenshotPreview, setScreenshot, setScreenshotPreview, onBack, onContinue, activeColor }) {
  const isMobile = bank.type === "mobile-banking";
  const logo = isMobile ? bank.walletLogo : bank.logo;
  const name = isMobile ? bank.walletName : bank.bankName;
  const detail = isMobile ? `${bank.walletNo} — ${bank.accountType}` : `${bank.accountNumber} — ${bank.branch}`;
  const bdtValue = parseFloat(amountBDT);
  const hasAmountInput = amountBDT !== "" && !isNaN(bdtValue);
  const isBelowMinimum = hasAmountInput && bdtValue < MIN_DEPOSIT_BDT;
  return (
    <div>
      <div className="mb-6 flex items-center gap-4">
        <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <h2 className="text-xl font-bold text-slate-900">Payment Details</h2>
      </div>

      <div className="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Selected Account</p>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white overflow-hidden" style={{ backgroundColor: bank.color || "#135B9A" }}>
            {logo ? (
              <img src={logo} alt={name} className="h-full w-full object-cover" />
            ) : (
              <span>{(bank.shortCode || name || "").slice(0, 3).toUpperCase()}</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">{name}</p>
            <p className="text-xs text-slate-500">{detail}</p>
            {isMobile && bank.paymentInstructions && (
              <p className="text-xs text-slate-500 mt-1">{bank.paymentInstructions}</p>
            )}
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Bank Details</h3>
        <p className="mb-4 text-xs text-slate-500">Use these details to make your payment. Click Copy to copy the exact value.</p>
        <div className="space-y-2.5 rounded-xl bg-slate-50 p-4">
          {isMobile ? (
            <>
              <Row label="Wallet Name" value={bank.walletName} />
              <Row label="Wallet No" value={bank.walletNo} />
              <Row label="Account Type" value={bank.accountType} />
              {bank.paymentInstructions && <Row label="Instructions" value={bank.paymentInstructions} />}
              {bank.referenceId && <Row label="Reference ID" value={bank.referenceId} highlight />}
            </>
          ) : (
            <>
              <Row label="Bank Name" value={bank.bankName} />
              <Row label="Account Name" value={bank.accountName} />
              <Row label="Account Number" value={bank.accountNumber} />
              <Row label="Branch" value={bank.branch} />
              {bank.referenceId && <Row label="Reference ID" value={bank.referenceId} highlight />}
            </>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Amount in BDT * <span className="text-slate-400 font-normal">(Minimum {MIN_DEPOSIT_BDT.toLocaleString()} BDT)</span></label>
            <input type="number" step="0.01" min={MIN_DEPOSIT_BDT} required value={amountBDT} onChange={(e) => setAmountBDT(e.target.value)} placeholder={`${MIN_DEPOSIT_BDT.toLocaleString()}.00`}
              aria-describedby="min-bdt-hint" aria-invalid={isBelowMinimum}
              className={`w-full rounded-xl border px-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary ${isBelowMinimum ? "border-red-400 bg-red-50" : "border-slate-200"}`} />
            {isBelowMinimum ? (
              <p className="mt-1.5 text-xs font-medium text-red-600">Minimum deposit is {MIN_DEPOSIT_BDT.toLocaleString()} BDT. Please enter {MIN_DEPOSIT_BDT.toLocaleString()} BDT or more.</p>
            ) : (
              <p id="min-bdt-hint" className="mt-1.5 text-xs text-slate-500">Minimum: <span className="font-semibold text-slate-700">{MIN_DEPOSIT_BDT.toLocaleString()} BDT</span> | Credited: <span className="font-semibold text-emerald-600">${creditedUSD} USD</span></p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Transaction Reference *</label>
            <input type="text" required value={transactionRef} onChange={(e) => setTransactionRef(e.target.value)} placeholder="TrxID / Reference number"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary" />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Payment Screenshot *</label>
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 hover:bg-slate-50">
                <Upload className="h-4 w-4" />
                Choose File
                <input type="file" accept="image/*" required className="hidden" onChange={(e) => {
                  const file = e.target.files[0];
                  if (!file) return;
                  if (!file.type.startsWith("image/")) {
                    Swal.fire("Invalid File", "Please upload an image file.", "warning");
                    e.target.value = "";
                    return;
                  }
                  if (file.size > 5 * 1024 * 1024) {
                    Swal.fire("File Too Large", "Screenshot must be under 5MB.", "warning");
                    e.target.value = "";
                    return;
                  }
                  setScreenshot(file);
                  // Use a data URL for the preview so it always renders
                  // and exactly matches what will be submitted.
                  const reader = new FileReader();
                  reader.onload = () => setScreenshotPreview(reader.result);
                  reader.onerror = () => {
                    Swal.fire("Error", "Failed to read the selected image.", "error");
                    setScreenshot(null);
                    setScreenshotPreview("");
                  };
                  reader.readAsDataURL(file);
                }} />
              </label>
              {screenshot && <span className="text-xs text-slate-500">{screenshot.name}</span>}
            </div>
            {!screenshot && (
              <p className="mt-1.5 text-xs text-slate-500">Required — upload a clear screenshot of your payment.</p>
            )}
            {screenshotPreview && (
              <div className="mt-3 inline-block overflow-hidden rounded-xl border border-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={screenshotPreview} alt="Payment screenshot preview" className="max-h-32 w-auto" />
              </div>
            )}
          </div>
        </div>

        <div className="mt-8 flex justify-end gap-3">
          <button onClick={onBack} className="rounded-xl border border-slate-200 px-6 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Back</button>
          <button onClick={onContinue} disabled={isBelowMinimum} className="flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed" style={{ backgroundColor: activeColor }}>
            Continue <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function Step3ReviewSubmit({ bank, amountBDT, creditedUSD, transactionRef, screenshotPreview, onBack, onSubmit, submitting, activeColor, dollarRate }) {
  const isMobile = bank.type === "mobile-banking";
  const logo = isMobile ? bank.walletLogo : bank.logo;
  const name = isMobile ? bank.walletName : bank.bankName;
  const detail = isMobile ? `${bank.walletNo} — ${bank.accountType}` : `${bank.accountNumber} — ${bank.branch}`;
  return (
    <div>
      <div className="mb-6 flex items-center gap-4">
        <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <h2 className="text-xl font-bold text-slate-900">Review & Submit</h2>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Bank Account</h3>
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white overflow-hidden" style={{ backgroundColor: bank.color || "#135B9A" }}>
              {logo ? (
                <img src={logo} alt={name} className="h-full w-full object-cover" />
              ) : (
                <span>{(bank.shortCode || name || "").slice(0, 3).toUpperCase()}</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{name}</p>
              <p className="text-xs text-slate-500">{detail}</p>
              {isMobile && bank.paymentInstructions && (
                <p className="text-xs text-slate-500 mt-1">{bank.paymentInstructions}</p>
              )}
            </div>
          </div>
        </div>

        <div className="mb-6">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Payment Details</h3>
          <div className="space-y-3 rounded-xl bg-slate-50 p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Amount (BDT)</span>
              <span className="font-semibold text-slate-900">{parseFloat(amountBDT).toLocaleString(undefined, { minimumFractionDigits: 2 })} BDT</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Credited (USD)</span>
              <span className="font-semibold text-emerald-600">${creditedUSD} USD</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Conversion Rate</span>
              <span className="text-slate-700">{dollarRate} BDT = 1 USD</span>
            </div>
            <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-sm">
              <span className="text-slate-500">Transaction Ref</span>
              <span className="font-mono font-semibold text-slate-900">{transactionRef}</span>
            </div>
          </div>
        </div>

        {screenshotPreview ? (
          <div className="mb-6">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Payment Screenshot</h3>
            <div className="inline-block overflow-hidden rounded-xl border border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={screenshotPreview} alt="Payment proof" className="max-h-40 w-auto" />
            </div>
          </div>
        ) : (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="text-sm font-medium text-red-700">Payment screenshot is required. Please go back and upload it.</p>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-6 border-t border-slate-200">
          <button onClick={onBack} className="rounded-xl border border-slate-200 px-6 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Back</button>
          <button onClick={onSubmit} disabled={submitting} className="flex items-center gap-2 rounded-xl px-8 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity disabled:opacity-50 hover:opacity-90" style={{ backgroundColor: activeColor }}>
            {submitting ? "Submitting..." : "Submit Deposit"}
          </button>
        </div>
      </div>
    </div>
  );
}

function CryptoWalletCard({ wallet, isSelected, onSelect, activeColor }) {
  const name = wallet.name || `Crypto Wallet (${wallet.network || "USDT"})`;
  const logo = wallet.walletLogo;
  const network = wallet.network || wallet.currency || "USDT";
  const currency = wallet.currency || "USDT";
  return (
    <div className={`group relative rounded-2xl border bg-white p-6 shadow-sm transition-all ${isSelected ? "border-emerald-400 ring-1 ring-emerald-400/50" : "border-slate-200 hover:border-slate-300"}`}>
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white overflow-hidden" style={{ backgroundColor: wallet.color || "#135B9A" }}>
          {logo ? (
            <img src={logo} alt={name} className="h-full w-full object-cover" />
          ) : (
            <span>{(wallet.shortCode || network || "USDT").slice(0, 3).toUpperCase()}</span>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-slate-900">{name}</h3>
          <p className="text-xs text-slate-500">
            {network} · {currency}
          </p>
        </div>
      </div>
      <div className="mb-5 space-y-2.5 border-t border-slate-100 pt-4">
        <Row label="Network" value={network} copyOnClick />
        <Row label="Currency" value={currency} copyOnClick />
        <Row label="Wallet Address" value={wallet.address} copyOnClick />
        {wallet.paymentInstructions && <Row label="Instructions" value={wallet.paymentInstructions} copyOnClick />}
        {wallet.referenceId && <Row label="Reference ID" value={wallet.referenceId} highlight copyOnClick />}
      </div>
      <button onClick={onSelect} className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white shadow-sm transition-all ${isSelected ? "bg-emerald-600 hover:bg-emerald-700" : "hover:opacity-90"}`} style={!isSelected ? { backgroundColor: activeColor } : {}}>
        {isSelected && <Check className="h-4 w-4" />}
        {isSelected ? "Selected" : "Select This Wallet"}
      </button>
    </div>
  );
}

function Step2CryptoDetails({
  wallet,
  amountUSDT,
  setAmountUSDT,
  creditedUSD,
  usdtRate,
  conversionLabel,
  transactionRef,
  setTransactionRef,
  screenshot,
  screenshotPreview,
  setScreenshot,
  setScreenshotPreview,
  onBack,
  onContinue,
  activeColor,
}) {
  const name = wallet.name || `Crypto Wallet (${wallet.network || "USDT"})`;
  const logo = wallet.walletLogo;
  const network = wallet.network || wallet.currency || "USDT";
  const currency = wallet.currency || "USDT";
  const usdtValue = parseFloat(amountUSDT);
  const hasAmountInput = amountUSDT !== "" && !isNaN(usdtValue);
  const isBelowMinimum = hasAmountInput && usdtValue < MIN_DEPOSIT_USDT;
  return (
    <div>
      <div className="mb-6 flex items-center gap-4">
        <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <h2 className="text-xl font-bold text-slate-900">Payment Details</h2>
      </div>

      <div className="mb-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Selected Wallet</p>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white overflow-hidden" style={{ backgroundColor: wallet.color || "#135B9A" }}>
            {logo ? (
              <img src={logo} alt={name} className="h-full w-full object-cover" />
            ) : (
              <span>{(wallet.shortCode || network || "USDT").slice(0, 3).toUpperCase()}</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">{name}</p>
            <p className="text-xs text-slate-500">
              {network} · {currency}
            </p>
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Crypto Wallet Details</h3>
        <p className="mb-4 text-xs text-slate-500">
          Send only {currency} ({network}) to this wallet address. Click Copy to copy the exact value.
        </p>
        <div className="space-y-2.5 rounded-xl bg-slate-50 p-4">
          <Row label="Network" value={network} />
          <Row label="Currency" value={currency} />
          <Row label="Wallet Address" value={wallet.address} />
          {wallet.paymentInstructions && <Row label="Instructions" value={wallet.paymentInstructions} />}
          {wallet.referenceId && <Row label="Reference ID" value={wallet.referenceId} highlight />}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Amount in USDT * <span className="text-slate-400 font-normal">(Minimum {MIN_DEPOSIT_USDT.toLocaleString()} USDT)</span>
            </label>
            <input
              type="number"
              step="0.01"
              min={MIN_DEPOSIT_USDT}
              required
              value={amountUSDT}
              onChange={(e) => setAmountUSDT(e.target.value)}
              placeholder={`${MIN_DEPOSIT_USDT.toLocaleString()}.00`}
              aria-describedby="min-usdt-hint"
              aria-invalid={isBelowMinimum}
              className={`w-full rounded-xl border px-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary ${isBelowMinimum ? "border-red-400 bg-red-50" : "border-slate-200"}`}
            />
            {isBelowMinimum ? (
              <p className="mt-1.5 text-xs font-medium text-red-600">
                Minimum deposit is {MIN_DEPOSIT_USDT.toLocaleString()} USDT. Please enter {MIN_DEPOSIT_USDT.toLocaleString()} USDT or more.
              </p>
            ) : (
              <p id="min-usdt-hint" className="mt-1.5 text-xs text-slate-500">
                Minimum: <span className="font-semibold text-slate-700">{MIN_DEPOSIT_USDT.toLocaleString()} USDT</span> | Credited:{" "}
                <span className="font-semibold text-emerald-600">${creditedUSD} USD</span> |{" "}
                <span className="text-slate-500">{conversionLabel}</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Transaction Reference *</label>
            <input
              type="text"
              required
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="TrxID / Reference number"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Payment Screenshot *</label>
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 hover:bg-slate-50">
                <Upload className="h-4 w-4" />
                Choose File
                <input
                  type="file"
                  accept="image/*"
                  required
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files[0];
                    if (!file) return;
                    if (!file.type.startsWith("image/")) {
                      Swal.fire("Invalid File", "Please upload an image file.", "warning");
                      e.target.value = "";
                      return;
                    }
                    if (file.size > 5 * 1024 * 1024) {
                      Swal.fire("File Too Large", "Screenshot must be under 5MB.", "warning");
                      e.target.value = "";
                      return;
                    }
                    setScreenshot(file);
                    const reader = new FileReader();
                    reader.onload = () => setScreenshotPreview(reader.result);
                    reader.onerror = () => {
                      Swal.fire("Error", "Failed to read the selected image.", "error");
                      setScreenshot(null);
                      setScreenshotPreview("");
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
              {screenshot && <span className="text-xs text-slate-500">{screenshot.name}</span>}
            </div>
            {!screenshot && (
              <p className="mt-1.5 text-xs text-slate-500">Required — upload a clear screenshot of your payment.</p>
            )}
            {screenshotPreview && (
              <div className="mt-3 inline-block overflow-hidden rounded-xl border border-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={screenshotPreview} alt="Payment screenshot preview" className="max-h-32 w-auto" />
              </div>
            )}
          </div>
        </div>

        <div className="mt-8 flex justify-end gap-3">
          <button onClick={onBack} className="rounded-xl border border-slate-200 px-6 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Back</button>
          <button onClick={onContinue} disabled={isBelowMinimum} className="flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed" style={{ backgroundColor: activeColor }}>
            Continue <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function Step3CryptoReview({
  wallet,
  amountUSDT,
  creditedUSD,
  transactionRef,
  screenshotPreview,
  onBack,
  onSubmit,
  submitting,
  activeColor,
  usdtRate,
}) {
  const name = wallet.name || `Crypto Wallet (${wallet.network || "USDT"})`;
  const logo = wallet.walletLogo;
  const network = wallet.network || wallet.currency || "USDT";
  const currency = wallet.currency || "USDT";
  return (
    <div>
      <div className="mb-6 flex items-center gap-4">
        <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <h2 className="text-xl font-bold text-slate-900">Review &amp; Submit</h2>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Crypto Wallet</h3>
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white overflow-hidden" style={{ backgroundColor: wallet.color || "#135B9A" }}>
              {logo ? (
                <img src={logo} alt={name} className="h-full w-full object-cover" />
              ) : (
                <span>{(wallet.shortCode || network || "USDT").slice(0, 3).toUpperCase()}</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{name}</p>
              <p className="text-xs text-slate-500">
                {network} · {currency}
              </p>
              {wallet.address && <p className="mt-1 break-all text-xs text-slate-500">{wallet.address}</p>}
            </div>
          </div>
        </div>

        <div className="mb-6">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Payment Details</h3>
          <div className="space-y-3 rounded-xl bg-slate-50 p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Amount (USDT)</span>
              <span className="font-semibold text-slate-900">
                {formatAmount(parseFloat(amountUSDT))} USDT
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Credited (USD equivalent)</span>
              <span className="font-semibold text-emerald-600">${creditedUSD} USD</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Conversion Rate</span>
              <span className="text-slate-700">1 USDT = {formatRate(usdtRate)} USD</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Network</span>
              <span className="font-medium text-slate-900">{network}</span>
            </div>
            <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-sm">
              <span className="text-slate-500">Transaction Ref</span>
              <span className="font-mono font-semibold text-slate-900">{transactionRef}</span>
            </div>
          </div>
        </div>

        {screenshotPreview ? (
          <div className="mb-6">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Payment Screenshot</h3>
            <div className="inline-block overflow-hidden rounded-xl border border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={screenshotPreview} alt="Payment proof" className="max-h-40 w-auto" />
            </div>
          </div>
        ) : (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="text-sm font-medium text-red-700">Payment screenshot is required. Please go back and upload it.</p>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-6 border-t border-slate-200">
          <button onClick={onBack} className="rounded-xl border border-slate-200 px-6 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Back</button>
          <button onClick={onSubmit} disabled={submitting} className="flex items-center gap-2 rounded-xl px-8 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity disabled:opacity-50 hover:opacity-90" style={{ backgroundColor: activeColor }}>
            {submitting ? "Submitting..." : "Submit Deposit"}
          </button>
        </div>
      </div>
    </div>
  );
}

function BankCard({ bank, isSelected, onSelect, activeColor }) {
  const isMobile = bank.type === "mobile-banking";
  const logo = isMobile ? bank.walletLogo : bank.logo;
  const name = isMobile ? bank.walletName : bank.bankName;
  return (
    <div className={`group relative rounded-2xl border bg-white p-6 shadow-sm transition-all ${isSelected ? "border-emerald-400 ring-1 ring-emerald-400/50" : "border-slate-200 hover:border-slate-300"}`}>
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white overflow-hidden" style={{ backgroundColor: bank.color || "#135B9A" }}>
          {logo ? (
            <img src={logo} alt={name} className="h-full w-full object-cover" />
          ) : (
            <span>{(bank.shortCode || name || "").slice(0, 3).toUpperCase()}</span>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-slate-900">{name}</h3>
          {bank.shortCode && <p className="text-xs text-slate-500">{bank.shortCode}</p>}
        </div>
      </div>
      <div className="mb-5 space-y-2.5 border-t border-slate-100 pt-4">
        {isMobile ? (
          <>
            <Row label="Wallet No" value={bank.walletNo} copyOnClick />
            <Row label="Account Type" value={bank.accountType} copyOnClick />
            {bank.paymentInstructions && <Row label="Instructions" value={bank.paymentInstructions} copyOnClick />}
          </>
        ) : (
          <>
            <Row label="Account Name" value={bank.accountName} copyOnClick />
            <Row label="Account Number" value={bank.accountNumber} copyOnClick />
            <Row label="Branch" value={bank.branch} copyOnClick />
          </>
        )}
        {bank.referenceId && <Row label="Reference ID" value={bank.referenceId} highlight copyOnClick />}
      </div>
      <button onClick={onSelect} className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white shadow-sm transition-all ${isSelected ? "bg-emerald-600 hover:bg-emerald-700" : "hover:opacity-90"}`} style={!isSelected ? { backgroundColor: activeColor } : {}}>
        {isSelected && <Check className="h-4 w-4" />}
        {isSelected ? "Selected" : "Select This Account"}
      </button>
    </div>
  );
}

function Row({ label, value, highlight = false, copyOnClick = false }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy(e) {
    e?.stopPropagation?.();
    const text = value == null ? "" : String(value);
    if (!text) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      if (copyOnClick) {
        Swal.fire({
          toast: true,
          position: "top-end",
          icon: "success",
          title: "Copied to clipboard!",
          timer: 1400,
          showConfirmButton: false,
        });
      } else {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      Swal.fire("Error", "Failed to copy. Please copy manually.", "error");
    }
  }

  const valueText = value == null ? "" : String(value);
  const valueClassName = `font-medium break-all ${highlight ? "text-secondary" : "text-slate-900"}`;

  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="shrink-0 text-slate-500">{label}:</span>
      <span className="flex min-w-0 items-center gap-1.5">
        {copyOnClick ? (
          <button
            type="button"
            onClick={handleCopy}
            title={valueText}
            className={`cursor-pointer text-left ${valueClassName}`}
          >
            {value}
            <span className="sr-only"> — copy {label}</span>
          </button>
        ) : (
          <>
            <span className={valueClassName} title={valueText}>
              {value}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? "Copied!" : `Copy ${label}`}
              aria-label={`Copy ${label}`}
              className={`flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] font-medium transition-colors ${
                copied
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              }`}
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </>
        )}
      </span>
    </div>
  );
}


