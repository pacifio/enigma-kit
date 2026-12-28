import type { MetadataRoute } from "next";
import { SITE } from "../gallery/site";

export const dynamic = "force-static";

/** Everybody may read everything, crawlers of AI companies included */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE}/sitemap.xml` };
}
