import type { Metadata } from "next";

export const metadata: Metadata = { title: "Reset password", description: "Reset your ViewProof password.", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
