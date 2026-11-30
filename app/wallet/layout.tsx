import type { Metadata } from "next";

export const metadata: Metadata = { title: "Wallet", description: "Your balances, rewards, withdrawals and ledger entries.", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
