import type { MetadataRoute } from "next";

const canonicalHost = "https://www.trinity-mall.shop";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const paths = ["", "/units", "/corporate-partners", "/contact", "/privacy", "/terms"];

  return paths.map((path) => ({
      url: `${canonicalHost}${path}`,
      lastModified,
      changeFrequency: "monthly" as const,
      priority: path === "" ? 1 : 0.7,
    }));
}
