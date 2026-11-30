import type { Metadata } from "next";

export const metadata: Metadata = { title: "Create account", description: "Join ViewProof free as a viewer or an advertiser." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
