import type { Metadata } from "next";

export const metadata: Metadata = { title: "Campaigns", description: "Fund campaigns, track verified views and manage budgets.", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
