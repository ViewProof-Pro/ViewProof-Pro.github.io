import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque/wght.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./globals.css";
import { Providers } from "@/components/providers";
import { Shell } from "@/components/shell";
import { themeScript } from "@/components/theme";
import { SITE_URL } from "@/lib/site";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const description = "Watch verified ads funded by real advertiser budgets. Every reward is written to a hash-chained ledger you can audit.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "ViewProof — verified views, provable rewards", template: "%s · ViewProof" },
  description,
  applicationName: "ViewProof",
  manifest: `${base}/manifest.webmanifest`,
  icons: { icon: `${base}/icon.svg`, apple: `${base}/icon-192.png` },
  appleWebApp: { capable: true, title: "ViewProof", statusBarStyle: "default" },
  openGraph: {
    type: "website", siteName: "ViewProof", title: "ViewProof — verified views, provable rewards", description,
    url: "/", images: [{ url: `${base}/og.png`, width: 1200, height: 630, alt: "ViewProof" }],
  },
  twitter: { card: "summary_large_image", title: "ViewProof — verified views, provable rewards", description, images: [`${base}/og.png`] },
};

export const viewport: Viewport = { themeColor: "#16233a", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
