import type { MetadataRoute } from "next";
import { items } from "../gallery/site";
import { address } from "./content";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "install", "changelog", ...items.map((e) => e.id)].map((id) => ({ url: address(id) }));
}
