import type { Metadata } from "next";

export const metadata: Metadata = { title: "Invite people", description: "Share your invite link and earn a share of every verified view.", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
