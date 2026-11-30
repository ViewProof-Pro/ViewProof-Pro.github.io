import type { Metadata } from "next";

export const metadata: Metadata = { title: "Plans", description: "Free and paid viewer plans, with the arithmetic shown up front." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
