"use server";
import { normalizeAppearance } from "@/lib/site-appearance";
import { normalizeSiteTranslations } from "@/lib/site-translations";
import { normalizeDesignBlocks } from "@/lib/design-blocks";
import { normalizeVisualEdits } from "@/lib/visual-editor";
import { serviceLeadSchema,carrierLeadSchema,publicLeadValues } from "@/lib/public-leads";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { canManageSite, readSessionToken } from "@/lib/auth";
import {
  appendJsonRecord,
  CompanyDetail,
  CustomPage,
  defaultSiteContent,
  readSiteContent,
  SiteBlock,
  SiteCard,
  writeSiteContent
} from "@/lib/site-content";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

async function requireSiteEditor() {
  const token = (await cookies()).get("transitos_session")?.value;
  const user = token ? await readSessionToken(token).catch(() => null) : null;
  if (!canManageSite(user)) redirect("/login?next=/site-admin");
}

function lines(value: string) {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseCards(value: string, fallback: SiteCard[]) {
  if (value.trim().startsWith("[")) {
    try {
      const cards: unknown = JSON.parse(value);
      if (Array.isArray(cards) && cards.length <= 500 && cards.every(c => c && ["title","subtitle","body","imageUrl"].every(k => typeof c[k] === "string"))) return cards;
    } catch { return fallback; }
  }
  const parsed = lines(value).map((line) => {
    const [title = "", subtitle = "", body = "", imageUrl = "", meta = ""] = line.split("|").map((item) => item.trim());
    return { title, subtitle, body, imageUrl, meta };
  }).filter((card) => card.title && card.body);

  return parsed.length ? parsed : fallback;
}

function parseCustomPages(value: string, fallback: CustomPage[]) {
  try {
    const parsed = JSON.parse(value) as CustomPage[];
    if (!Array.isArray(parsed)) return fallback;
    return parsed.map((page, index): CustomPage => ({
      id: page.id || `sayfa-${index + 1}`,
      title: page.title || "Yeni Sayfa",
      slug: (page.slug || page.title || `sayfa-${index + 1}`)
        .toLowerCase()
        .replaceAll("ı", "i")
        .replaceAll("ğ", "g")
        .replaceAll("ü", "u")
        .replaceAll("ş", "s")
        .replaceAll("ö", "o")
        .replaceAll("ç", "c")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, ""),
      summary: page.summary || "",
      heroImageUrl: page.heroImageUrl || "",
      blocks: Array.isArray(page.blocks) ? page.blocks.map((block, blockIndex): SiteBlock => {
        const type: SiteBlock["type"] = block.type === "image" || block.type === "card" ? block.type : "text";
        return {
          id: block.id || `blok-${blockIndex + 1}`,
          type,
          title: block.title || "Yeni Blok",
          body: block.body || "",
          imageUrl: block.imageUrl || ""
        };
      }) : []
    }));
  } catch {
    return fallback;
  }
}

function parseCompanyDetails(value: string, fallback: CompanyDetail[]) {
  try {
    const parsed = JSON.parse(value) as CompanyDetail[];
    if (!Array.isArray(parsed)) return fallback;
    return parsed.map((detail, index): CompanyDetail => ({
      id: detail.id || `kunye-${index + 1}`,
      label: String(detail.label || "Yeni Bilgi").trim(),
      value: String(detail.value || "").trim(),
      action: detail.action === "phone" || detail.action === "email" || detail.action === "map" ? detail.action : "none"
    })).filter((detail) => detail.label && detail.value);
  } catch {
    return fallback;
  }
}

export async function saveSiteContent(formData: FormData) {
  await requireSiteEditor();
  const existing = await readSiteContent();
  let appearance = existing.appearance;
  const appearanceInput = text(formData, "appearance");
  if (appearanceInput) {
    try { appearance = normalizeAppearance(JSON.parse(appearanceInput)); }
    catch { /* Keep the saved design when a malformed editor payload arrives. */ }
  }
  await writeSiteContent({
    ...existing,
    companyName: text(formData, "companyName") || defaultSiteContent.companyName,
    brandLine: text(formData, "brandLine") || defaultSiteContent.brandLine,
    heroTitle: text(formData, "heroTitle") || defaultSiteContent.heroTitle,
    heroSubtitle: text(formData, "heroSubtitle") || defaultSiteContent.heroSubtitle,
    gatewayImageUrl: text(formData, "gatewayImageUrl") || defaultSiteContent.gatewayImageUrl,
    homeHeroImageUrl: text(formData, "homeHeroImageUrl") || defaultSiteContent.homeHeroImageUrl,
    fleetHeroImageUrl: text(formData, "fleetHeroImageUrl") || defaultSiteContent.fleetHeroImageUrl,
    vipHeroImageUrl: text(formData, "vipHeroImageUrl") || defaultSiteContent.vipHeroImageUrl,
    companySummary: text(formData, "companySummary") || defaultSiteContent.companySummary,
    contactPhone: text(formData, "contactPhone") || defaultSiteContent.contactPhone,
    contactEmail: text(formData, "contactEmail") || defaultSiteContent.contactEmail,
    whatsappNumber: text(formData, "whatsappNumber") || text(formData, "contactPhone") || defaultSiteContent.whatsappNumber,
    address: text(formData, "address") || defaultSiteContent.address,
    taxOffice: text(formData, "taxOffice") || defaultSiteContent.taxOffice,
    taxNumber: text(formData, "taxNumber") || defaultSiteContent.taxNumber,
    companyDetails: parseCompanyDetails(text(formData, "companyDetails"), defaultSiteContent.companyDetails),
    transitosTitle: text(formData, "transitosTitle") || defaultSiteContent.transitosTitle,
    transitosBody: text(formData, "transitosBody") || defaultSiteContent.transitosBody,
    mobileAppTitle: text(formData, "mobileAppTitle") || defaultSiteContent.mobileAppTitle,
    mobileAppBody: text(formData, "mobileAppBody") || defaultSiteContent.mobileAppBody,
    mobileAppImageUrl: text(formData, "mobileAppImageUrl") || defaultSiteContent.mobileAppImageUrl,
    tickerItems: lines(text(formData, "tickerItems")).length ? lines(text(formData, "tickerItems")) : defaultSiteContent.tickerItems,
    fleet: parseCards(text(formData, "fleet"), defaultSiteContent.fleet),
    vipFleet: parseCards(text(formData, "vipFleet"), defaultSiteContent.vipFleet),
    services: parseCards(text(formData, "services"), defaultSiteContent.services),
    privileges: parseCards(text(formData, "privileges"), defaultSiteContent.privileges),
    references: parseCards(text(formData, "references"), defaultSiteContent.references),
    customPages: parseCustomPages(text(formData, "customPages"), defaultSiteContent.customPages),
    appearance,
    visualEdits: formData.has("visualEdits") ? normalizeVisualEdits(JSON.parse(text(formData,"visualEdits") || "{}")) : existing.visualEdits,
    designBlocks: formData.has("designBlocks") ? normalizeDesignBlocks(JSON.parse(text(formData,"designBlocks") || "{}")) : existing.designBlocks,
    translations: formData.has("translations") ? normalizeSiteTranslations(JSON.parse(text(formData,"translations") || "{}")) : existing.translations
  });

  revalidatePath("/");
  revalidatePath("/seflektur");
  revalidatePath("/seflektur/hizmetler");
  revalidatePath("/seflektur/filo");
  revalidatePath("/seflektur/vip");
  revalidatePath("/seflektur/ayricaliklar");
  revalidatePath("/seflektur/referanslar");
  revalidatePath("/seflektur/iletisim");
  revalidatePath("/seflektur/sayfa/[slug]", "page");
  revalidatePath("/seflektur/transitos");
  revalidatePath("/site-admin");
  revalidatePath("/[locale]", "page");
  revalidatePath("/[locale]", "layout");
  redirect("/site-admin?saved=1");
}

export async function submitCarrierApplication(formData: FormData) {
  if(text(formData,"_website"))redirect("/seflektur/tasimacilar?sent=1");
  const result=carrierLeadSchema.safeParse(publicLeadValues(formData,["companyName","authorizedPerson","phone","email","city","vehicleCount","vehicleTypes","note"]));
  if(!result.success)redirect("/seflektur/tasimacilar?error=validation");
  await appendJsonRecord("carrier",result.data);
  redirect("/seflektur/tasimacilar?sent=1");
}

export async function submitServiceRequest(formData: FormData) {
  if(text(formData,"_website"))redirect("/seflektur/teklif?sent=1");
  const result=serviceLeadSchema.safeParse(publicLeadValues(formData,["companyName","contactPerson","phone","email","serviceType","routeInfo","passengerCount","note"]));
  if(!result.success)redirect("/seflektur/teklif?error=validation");
  await appendJsonRecord("service",result.data);
  redirect("/seflektur/teklif?sent=1");
}
