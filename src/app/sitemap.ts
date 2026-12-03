import type { MetadataRoute } from "next";
import { readSiteContent } from "@/lib/site-content";
import { servicePages } from "@/app/seflektur/hizmetler/service-pages";
import { corporateAlternates } from "@/lib/corporate-seo";
import { corporateSections } from "@/lib/corporate-routes";

const siteUrl = "https://www.seflektur.com";

const staticCorporateRoutes = [
  "/eng", "/de", "/es", "/it", "/fr", "/zh",
  "/seflektur",
  "/seflektur/hizmetler",
  "/seflektur/hizmetler/personel-servisi",
  "/seflektur/hizmetler/okul-servisi",
  "/seflektur/hizmetler/vip-transfer",
  "/seflektur/filo",
  "/seflektur/vip",
  "/seflektur/ayricaliklar",
  "/seflektur/standartlar",
  "/seflektur/referanslar",
  "/seflektur/transitos",
  "/seflektur/iletisim",
  "/seflektur/tasimacilar",
  "/seflektur/teklif"
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const content = await readSiteContent();
  const customRoutes = content.customPages
    .filter((page) => Boolean(page.slug))
    .map((page) => `/seflektur/sayfa/${page.slug}`);

  const routes = Array.from(new Set([...staticCorporateRoutes, ...servicePages.map(service=>`/seflektur/hizmetler/${service.slug}`), ...customRoutes]));
  for (const locale of ["eng", "de", "es", "it", "fr", "zh"]) {
    for (const section of ["services", "fleet", "contact", "vip", "privileges", "standards", "references"]) routes.push(`/${locale}/${section}`);
  }
  const routeImages: Record<string, string[]> = {
    "/seflektur": [`${siteUrl}/site-media/hero-home.png`],
    "/seflektur/hizmetler": [`${siteUrl}/site-media/service-personnel.png`, `${siteUrl}/site-media/service-school.png`],
    "/seflektur/filo": [`${siteUrl}/site-media/hero-fleet.png`],
    "/seflektur/vip": [`${siteUrl}/site-media/hero-vip.png`],
    "/seflektur/transitos": [`${siteUrl}/site-media/transitos-mobile.png`]
  };

  return routes.map((route) => {
    const section=route.split("/")[2];
    const trPath=route.startsWith("/seflektur")?route:section?`/seflektur/${corporateSections[section as keyof typeof corporateSections]}`:"/seflektur";
    return ({
    url: `${siteUrl}${route}`,
    images: routeImages[trPath],
    alternates:{languages:corporateAlternates(trPath)},
    changeFrequency: route === "/" || route === "/seflektur" ? "weekly" : "monthly",
    priority: route === "/seflektur" ? 1 : ["/seflektur/hizmetler", "/seflektur/teklif", "/seflektur/iletisim"].includes(route) ? 0.85 : 0.7
  });});
}

