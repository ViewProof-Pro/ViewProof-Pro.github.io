import type { Metadata } from "next";

export const metadata: Metadata = { title: "Account", description: "Profile, security, identity verification and preferences.", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
