import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy", description: "What ViewProof stores and why." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
