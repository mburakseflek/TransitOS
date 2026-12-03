import type { Metadata } from "next";
import type { SiteContent } from "@/lib/site-content";
import { corporateAlternates,keywordGroups,languageTags } from "@/lib/corporate-seo";
import { corporateHref,type CorporateLocale } from "@/lib/corporate-routes";
import { corporateSections } from "@/lib/corporate-routes";
import { internationalCopy } from "@/lib/languages";
import { translate } from "@/lib/corporate-locale";
import { servicePages } from "./hizmetler/service-pages";

export const seflekSiteUrl = "https://www.seflektur.com";

export const defaultSeflekTitle =
  "Şeflek Tur | İstanbul Personel Servisi, Okul Servisi ve VIP Transfer";

export const defaultSeflekDescription =
  "İstanbul'da personel taşımacılığı, okul servisi ve VIP transfer hizmetleri sunan Şeflek Tur; güvenli, konforlu ve zamanında ulaşım çözümleriyle kurumsal ve bireysel müşterilerine hizmet vermektedir.";

export const seflekKeywords = [
  "İstanbul personel servisi",
  "İstanbul okul servisi",
  "VIP transfer İstanbul",
  "İstanbul personel taşımacılığı",
  "Kurumsal servis",
  "Şeflek Tur",
  "kurumsal taşımacılık",
  "organizasyon taşımacılığı",
  "İstanbul servis firması"
];

type CorporateMetadataInput = {
  title?: string;
  description?: string;
  path?: string;
  image?: string;
  locale?: CorporateLocale;
};

export function createCorporateMetadata({
  title = defaultSeflekTitle,
  description = defaultSeflekDescription,
  path = "/",
  image = "/og-image.jpg",
  locale = "tr"
}: CorporateMetadataInput = {}): Metadata {
  const canonicalPath = path.startsWith("/") ? path : `/${path}`;
  const canonicalUrl = new URL(corporateHref(locale,canonicalPath), seflekSiteUrl).toString();

  return {
    metadataBase: new URL(seflekSiteUrl),
    title,
    description,
    keywords: locale==="tr" ? keywordGroups[canonicalPath]||seflekKeywords : ["Şeflek Tur"],
    alternates: {
      canonical: canonicalUrl,
      languages: corporateAlternates(canonicalPath)
    },
    openGraph: {
      type: "website",
      locale: languageTags[locale].replace("-","_"),
      siteName: "Şeflek Tur",
      title,
      description,
      url: canonicalUrl,
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: title
        }
      ]
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image]
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1
      }
    },
    category: "transportation",
    applicationName: "Şeflek Tur",
    creator: "Şeflek Tur",
    publisher: "Şeflek Tur Turizm & Yolcu Taşımacılığı",
    verification: {
      google: process.env.GOOGLE_SITE_VERIFICATION,
      yandex: process.env.YANDEX_SITE_VERIFICATION,
      other: process.env.BING_SITE_VERIFICATION
        ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION }
        : undefined
    },
    other: {
      "geo.region": "TR-34",
      "geo.placename": "İstanbul",
      "format-detection": "telephone=yes"
    }
  };
}

export function localizedCorporateMetadata(locale:Exclude<CorporateLocale,"tr">,section?:keyof typeof corporateSections){
  const copy=internationalCopy[locale];
  const titles={services:"Hizmetler",fleet:"Filo",contact:"İletişim",vip:"VIP Araçlar",privileges:"Ayrıcalıklar",standards:"Belgeler ve Standartlar",references:"Referanslar"};
  const description=section==="services"?copy.items.join(" · "):section==="fleet"?copy.fleetBody:section==="contact"?copy.body:section==="vip"?`${copy.items[2]}. ${copy.note}`:section?`${translate(locale,titles[section])}. ${copy.intro}`:copy.intro;
  return createCorporateMetadata({locale,title:`${section?translate(locale,titles[section]):copy.title} | Şeflek Tur`,description,path:section?`/seflektur/${corporateSections[section]}`:"/seflektur"});
}

export function createOrganizationJsonLd(content: SiteContent) {
  const telephone = isPlaceholder(content.contactPhone) ? undefined : content.contactPhone;
  const email = isPlaceholder(content.contactEmail) ? undefined : content.contactEmail;
  const streetAddress = isPlaceholder(content.address) ? undefined : content.address;

  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${seflekSiteUrl}/#organization`,
    name: content.companyName || "Şeflek Tur",
    legalName: "Şeflek Tur Turizm & Yolcu Taşımacılığı",
    description: content.companySummary,
    url: `${seflekSiteUrl}/seflektur`,
    logo: {
      "@type": "ImageObject",
      url: `${seflekSiteUrl}/brand/seflek-logo-navy.png`
    },
    image: `${seflekSiteUrl}/og-image.jpg`,
    telephone,
    email,
    address: {
      "@type": "PostalAddress",
      streetAddress,
      addressLocality: "Esenyurt",
      addressRegion: "İstanbul",
      addressCountry: "TR"
    },
    areaServed: {
      "@type": "AdministrativeArea",
      name: "İstanbul"
    },
    contactPoint: telephone || email ? {
      "@type": "ContactPoint",
      telephone,
      email,
      contactType: "customer service",
      areaServed: "TR",
      availableLanguage: "Turkish"
    } : undefined,
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Şeflek Tur Ulaşım Hizmetleri",
      itemListElement: servicePages.map(({ slug, title, intro }) => ({
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          "@id": `${seflekSiteUrl}/seflektur/hizmetler/${slug}#service`,
          url: `${seflekSiteUrl}/seflektur/hizmetler/${slug}`,
          name: title,
          description: intro,
          areaServed: "İstanbul"
        }
      }))
    },
    knowsAbout: [
      "İstanbul personel servisi",
      "İstanbul okul servisi",
      "VIP transfer İstanbul",
      "Kurumsal servis ve güzergah planlama",
      "Yolcu taşımacılığı operasyon yönetimi"
    ],
    slogan: "Planlı, güvenli ve izlenebilir yolcu taşımacılığı"
  };
}

export const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${seflekSiteUrl}/#website`,
  url: `${seflekSiteUrl}/seflektur`,
  name: "Şeflek Tur",
  alternateName: "Şeflek Tur Turizm & Yolcu Taşımacılığı",
  inLanguage: "tr-TR",
  publisher: { "@id": `${seflekSiteUrl}/#organization` }
};

export function createServiceJsonLd({
  name,
  description,
  path,
  image,
  serviceTypes
}: {
  name: string;
  description: string;
  path: string;
  image?: string;
  serviceTypes?: string[];
}) {
  const url = `${seflekSiteUrl}${path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        "@id": `${url}#service`,
        name,
        description,
        url,
        image: image ? `${seflekSiteUrl}${image}` : undefined,
        provider: { "@id": `${seflekSiteUrl}/#organization` },
        areaServed: { "@type": "City", name: "İstanbul" },
        serviceType: serviceTypes ?? [name],
        audience: [
          { "@type": "BusinessAudience", audienceType: "Kurumlar ve işletmeler" },
          { "@type": "Audience", audienceType: "Bireysel yolcular" }
        ]
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Şeflek Tur", item: `${seflekSiteUrl}/seflektur` },
          { "@type": "ListItem", position: 2, name, item: url }
        ]
      }
    ]
  };
}

export function createHomePageJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${seflekSiteUrl}/seflektur#webpage`,
    url: `${seflekSiteUrl}/seflektur`,
    name: defaultSeflekTitle,
    description: defaultSeflekDescription,
    inLanguage: "tr-TR",
    isPartOf: { "@id": `${seflekSiteUrl}/#website` },
    about: { "@id": `${seflekSiteUrl}/#organization` },
    primaryImageOfPage: { "@type": "ImageObject", url: `${seflekSiteUrl}/site-media/hero-home.png` }
  };
}

export const corporateFaqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "Şeflek Tur hangi taşımacılık hizmetlerini sunar?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Şeflek Tur İstanbul'da personel servisi, okul servisi, VIP transfer, kurumsal taşımacılık ve organizasyon taşımacılığı hizmetleri sunar."
      }
    },
    {
      "@type": "Question",
      name: "İstanbul'da personel servisi hizmeti veriyor musunuz?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Evet. Şeflek Tur, İstanbul genelinde kurumlara özel personel taşımacılığı, güzergah planlama ve servis operasyon takibi sağlar."
      }
    },
    {
      "@type": "Question",
      name: "Okul servisi ve öğrenci taşımacılığı hizmeti alabilir miyim?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Şeflek Tur, güvenli sürüş, düzenli evrak kontrolü ve planlı operasyon yaklaşımıyla okul servisi ve öğrenci taşımacılığı hizmeti verir."
      }
    },
    {
      "@type": "Question",
      name: "VIP transfer hizmetiniz hangi araçlarla sağlanır?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "VIP transfer hizmetlerinde Mercedes-Benz Vito, Volkswagen Transporter ve Mercedes-Benz E Serisi gibi konfor odaklı araçlar kullanılabilir."
      }
    },
    {
      "@type": "Question",
      name: "TransitOS ne işe yarar?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "TransitOS; araç, taşeron, proje, servis planı, hakediş, fatura ve operasyon raporlarını web tabanlı olarak takip etmek için kullanılan Şeflek Tur operasyon platformudur."
      }
    },
    {
      "@type": "Question",
      name: "Taşımacı başvurusu nasıl yapılır?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Şeflek Tur ile çalışmak isteyen taşımacılar web sitesindeki taşımacı başvuru formunu doldurarak değerlendirme sürecini başlatabilir."
      }
    }
  ]
};

export const corporateFaqItems = corporateFaqJsonLd.mainEntity.map((item) => ({
  question: item.name,
  answer: item.acceptedAnswer.text
}));

function isPlaceholder(value: string) {
  const normalized = value.trim();
  return !normalized || /\(000\)|000000|example\.com/i.test(normalized);
}
