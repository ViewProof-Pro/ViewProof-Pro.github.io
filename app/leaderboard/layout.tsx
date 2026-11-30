import type { Metadata } from "next";

export const metadata: Metadata = { title: "Leaderboard", description: "This week's most active viewers.", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
