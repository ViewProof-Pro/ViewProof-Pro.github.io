import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms", description: "Terms of use for the ViewProof demo." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
