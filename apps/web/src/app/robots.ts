import { LOCALES } from "@as/contracts";
import type { MetadataRoute } from "next";
import { loadWebEnv } from "@/config/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...LOCALES.flatMap((l) => [`/${l}/member`, `/${l}/admin`, `/${l}/verify`])],
    },
    sitemap: `${loadWebEnv().PUBLIC_ORIGIN}/sitemap.xml`,
  };
}
