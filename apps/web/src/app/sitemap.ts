import { LOCALES } from "@as/contracts";
import type { MetadataRoute } from "next";
import { loadWebEnv } from "@/config/env";
import { publishedList } from "@/lib/public-content";

// Built on request so it always lists what is published now (and a build never needs the API).
export const dynamic = "force-dynamic";

const PAGES = ["", "/about", "/fields", "/projects", "/news", "/membership", "/partners", "/contact", "/policies", "/governance"] as const;

/** Public pages in both languages, plus published news, events and projects. Private areas never appear. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = loadWebEnv().PUBLIC_ORIGIN;
  const entry = (path: string, lastModified?: string): MetadataRoute.Sitemap[number] => ({
    url: `${origin}/${LOCALES[0]}${path}`,
    ...(lastModified ? { lastModified } : {}),
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `${origin}/${l}${path}`])) },
  });
  const [posts, projects] = await Promise.all([publishedList("post"), publishedList("project")]);
  return [
    ...PAGES.map((p) => entry(p)),
    ...(posts.ok ? posts.items.map((i) => entry(`/news/${i.slug}`, i.publishedAt)) : []),
    ...(projects.ok ? projects.items.map((i) => entry(`/projects/${i.slug}`, i.publishedAt)) : []),
  ];
}
