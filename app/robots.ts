import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin/", "/wallet/", "/account/", "/advertiser/", "/notifications/"] },
    sitemap: `${SITE_URL}${base}/sitemap.xml`,
  };
}
