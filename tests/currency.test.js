import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CUSTOMER_TYPE_BDT,
  CUSTOMER_TYPE_GLOBAL,
  CUSTOMER_TYPE_GROUPS,
  CUSTOMER_TYPE_OPTIONS,
  DEFAULT_USDT_RATE,
  MIN_DEPOSIT_BDT,
  MIN_DEPOSIT_USDT,
  describeCryptoWalletAccount,
  formatConversionLabel,
  formatUsdtToUsd,
  getAccountCurrency,
  getCryptoWalletAccounts,
  getCustomerTypeMeta,
  getDepositDisplayAmounts,
  getUsdtRateFromSettings,
  isCryptoWalletAccount,
  isGlobalClient,
  isGlobalDeposit,
  isValidCustomerType,
  normalizeCustomerType,
  parseUsdtRate,
  round2,
  usdToUsdt,
  usdtToUsd,
  validateUsdtRate,
} from "../lib/currency.js";

describe("customer type helpers", () => {
  it("normalizes legacy and global customer types", () => {
    assert.equal(normalizeCustomerType(null), CUSTOMER_TYPE_BDT);
    assert.equal(normalizeCustomerType(undefined), CUSTOMER_TYPE_BDT);
    assert.equal(normalizeCustomerType(""), CUSTOMER_TYPE_BDT);
    assert.equal(normalizeCustomerType("bdt_client"), CUSTOMER_TYPE_BDT);
    assert.equal(normalizeCustomerType(" Global_Client "), CUSTOMER_TYPE_GLOBAL);
    assert.equal(normalizeCustomerType("other"), CUSTOMER_TYPE_BDT);
  });

  it("validates only supported stored customer types", () => {
    assert.equal(isValidCustomerType(CUSTOMER_TYPE_BDT), true);
    assert.equal(isValidCustomerType(CUSTOMER_TYPE_GLOBAL), true);
    assert.equal(isValidCustomerType("global"), false);
    assert.equal(isValidCustomerType(null), false);
  });

  it("detects Global Clients and their account currency", () => {
    assert.equal(isGlobalClient("global_client"), true);
    assert.equal(isGlobalClient("bdt_client"), false);
    assert.equal(isGlobalClient(undefined), false);
    assert.equal(getAccountCurrency("global_client"), "USDT");
    assert.equal(getAccountCurrency("bdt_client"), "BDT");
  });

  it("groups options under BDT and USD plans", () => {
    assert.equal(CUSTOMER_TYPE_OPTIONS.length, 2);
    assert.deepEqual(
      CUSTOMER_TYPE_GROUPS.map((group) => group.plan),
      ["Plan For BDT Client", "Plan For USD Client"]
    );
    assert.equal(CUSTOMER_TYPE_GROUPS[0].options[0].value, CUSTOMER_TYPE_BDT);
    assert.equal(CUSTOMER_TYPE_GROUPS[1].options[0].value, CUSTOMER_TYPE_GLOBAL);

    const meta = getCustomerTypeMeta("global_client");
    assert.equal(meta.label, "Global Client");
    assert.equal(meta.plan, "Plan For USD Client");
    assert.equal(meta.currency, "USDT");
  });
});

describe("USDT rate parsing and validation", () => {
  it("falls back to the default rate for invalid values", () => {
    assert.equal(parseUsdtRate(undefined), DEFAULT_USDT_RATE);
    assert.equal(parseUsdtRate(null, 1.02), 1.02);
    assert.equal(parseUsdtRate("", 2), 2);
    assert.equal(parseUsdtRate("0"), 1);
    assert.equal(parseUsdtRate(-1), 1);
    assert.equal(parseUsdtRate("abc"), 1);
    assert.equal(parseUsdtRate(Infinity), 1);
    assert.equal(parseUsdtRate("1.025"), 1.025);
    assert.equal(parseUsdtRate("0.0000001"), 1);
    assert.equal(getUsdtRateFromSettings({ usdtRate: "1.01" }), 1.01);
    assert.equal(getUsdtRateFromSettings(null), 1);
  });

  it("validates positive finite rates on save", () => {
    assert.deepEqual(validateUsdtRate("1.02"), { ok: true, value: 1.02 });
    assert.deepEqual(validateUsdtRate(1), { ok: true, value: 1 });
    for (const bad of ["", "   ", 0, "0", -1, "abc", null, undefined, NaN, Infinity, {}, true, "0.0000001", 0.0000001]) {
      const result = validateUsdtRate(bad);
      assert.equal(result.ok, false, `expected ${String(bad)} to be rejected`);
      assert.ok(result.message);
    }
  });
});

describe("USDT/USD conversion helpers", () => {
  it("rounds to cents", () => {
    assert.equal(round2(0.1 + 0.2), 0.3);
    assert.equal(round2("12.345"), 12.35);
    assert.equal(round2(NaN), 0);
  });

  it("converts between USDT and internal USD", () => {
    assert.equal(usdtToUsd(100, 1), 100);
    assert.equal(usdtToUsd(100, 1.02), 102);
    assert.equal(usdtToUsd("50.5", 1.01), 51.01);
    assert.equal(usdtToUsd("bad", 1.02), 0);
    assert.equal(usdToUsdt(102, 1.02), 100);
    assert.equal(usdToUsdt(51.01, 1.01), 50.5);
    assert.equal(usdToUsdt("bad", 1.02), 0);
  });

  it("formats readable conversion labels", () => {
    assert.equal(formatConversionLabel(1), "1 USDT = 1 USD");
    assert.equal(formatConversionLabel("1.0200"), "1 USDT = 1.02 USD");
    assert.equal(formatUsdtToUsd(100, 1.02), "100.00 USDT = $102.00");
  });

  it("keeps deposit minimums explicit", () => {
    assert.equal(MIN_DEPOSIT_BDT, 1000);
    assert.equal(MIN_DEPOSIT_USDT, 10);
  });
});

describe("deposit display helpers", () => {
  it("detects Global deposits and prefers stored USDT values", () => {
    assert.equal(isGlobalDeposit({ customerType: "global_client" }), true);
    assert.equal(isGlobalDeposit({ currency: "USDT" }), true);
    assert.equal(isGlobalDeposit({ currency: "BDT" }), false);
    assert.equal(isGlobalDeposit(null), false);

    const display = getDepositDisplayAmounts(
      { customerType: "global_client", amount: 102, creditedUSD: 102, amountUSDT: 100, usdtRate: 1.02 },
      1
    );
    assert.equal(display.isGlobal, true);
    assert.equal(display.currency, "USDT");
    assert.equal(display.amountUSDT, 100);
    assert.equal(display.usdAmount, 102);
    assert.equal(display.usdtRate, 1.02);
  });

  it("derives USDT for legacy Global deposit rows using the configured rate", () => {
    const display = getDepositDisplayAmounts(
      { customerType: "global_client", amount: 102, creditedUSD: 102 },
      1.02
    );
    assert.equal(display.amountUSDT, 100);
    assert.equal(display.usdAmount, 102);
  });

  it("keeps BDT deposit rows unchanged", () => {
    const display = getDepositDisplayAmounts({ amount: 10, creditedUSD: 10, amountBDT: 1290 }, 1.02);
    assert.equal(display.isGlobal, false);
    assert.equal(display.currency, "BDT");
    assert.equal(display.amountBDT, 1290);
    assert.equal(display.usdAmount, 10);
    assert.equal(display.amountUSDT, null);
  });
});

describe("crypto wallet helpers", () => {
  it("filters and describes crypto wallet accounts", () => {
    const accounts = [
      { _id: "1", type: "mobile-banking", walletName: "bKash" },
      {
        _id: "2",
        type: "crypto-wallet",
        network: "TRC20",
        currency: "USDT",
        address: "TXYZ",
        paymentInstructions: "Send only USDT",
        referenceId: "REF1",
      },
    ];
    assert.equal(isCryptoWalletAccount(accounts[0]), false);
    assert.equal(isCryptoWalletAccount(accounts[1]), true);
    assert.equal(getCryptoWalletAccounts(accounts).length, 1);
    assert.equal(getCryptoWalletAccounts(null).length, 0);

    const described = describeCryptoWalletAccount(accounts[1]);
    assert.equal(described.id, "2");
    assert.equal(described.name, "Crypto Wallet (TRC20)");
    assert.equal(described.network, "TRC20");
    assert.equal(described.currency, "USDT");
    assert.equal(described.address, "TXYZ");
    assert.equal(describeCryptoWalletAccount(null), null);
  });
});
