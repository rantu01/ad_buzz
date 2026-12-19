"use client";

import WalletLogHistory from "../components/WalletLogHistory";

export default function ManualTopupHistoryPage() {
  return (
    <WalletLogHistory
      eyebrow="Wallet"
      title="Manual Topup History"
      subtitle="Wallet topups added manually by Adsbuzz staff or administrators."
      type="admin"
      badgeLabel="Manual Topup"
      badgeClass="bg-amber-50 text-amber-700"
      totalLabel="Total Manual Topup"
      monthLabel="Manual Topups This Month"
      countLabel="Total Manual Topups"
      lastLabel="Last Manual Topup"
      infoText="Manual topups are wallet credits added by Adsbuzz staff or system administrators. Customer-initiated deposits are listed separately under Deposit History."
      emptyTitle="No manual topups yet"
      emptyText="Manual wallet topups entered by staff will appear here."
    />
  );
}
