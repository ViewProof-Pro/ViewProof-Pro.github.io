import type { Metadata } from "next";

export const metadata: Metadata = { title: "Watch ads", description: "Watch verified ads and earn USDT rewards.", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
