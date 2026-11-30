import type { Metadata } from "next";

export const metadata: Metadata = { title: "How it works", description: "Where the money comes from, how each view is split, and what makes a view count." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
