import { readSiteContent } from "@/lib/site-content";
import { servicePages } from "@/app/seflektur/hizmetler/service-pages";

export const dynamic = "force-dynamic";

export async function GET() {
  const content = await readSiteContent();
  const services = content.services
    .map((service) => `- ${service.title}: ${service.body}`)
    .join("\n");

  const body = `# Şeflek Tur

> İstanbul merkezli kurumsal personel taşımacılığı, okul servisi, VIP transfer, turizm ve organizasyon ulaşımı sağlayıcısı.

## Resmi site
- Ana sayfa: https://www.seflektur.com/seflektur
- Hizmetler: https://www.seflektur.com/seflektur/hizmetler
- Filo: https://www.seflektur.com/seflektur/filo
- VIP transfer: https://www.seflektur.com/seflektur/vip
- Belgeler ve standartlar: https://www.seflektur.com/seflektur/standartlar
- Referanslar: https://www.seflektur.com/seflektur/referanslar
- İletişim: https://www.seflektur.com/seflektur/iletisim
- Hizmet talebi: https://www.seflektur.com/seflektur/teklif

## Hizmetler
${services}

## Hizmet rehberleri
${servicePages.map(service=>`- [${service.title}](https://www.seflektur.com/seflektur/hizmetler/${service.slug}): ${service.intro}`).join("\n")}

## Languages
- [English](https://www.seflektur.com/eng)
- [Deutsch](https://www.seflektur.com/de)
- [Español](https://www.seflektur.com/es)
- [Italiano](https://www.seflektur.com/it)
- [Français](https://www.seflektur.com/fr)
- [中文](https://www.seflektur.com/zh)

## Operasyon yaklaşımı
${content.companySummary}

Şeflek Tur, hizmet planlamasını araç, sürücü, güzergah, servis, evrak ve raporlama süreçlerini izleyen TransitOS altyapısıyla destekler.

## İletişim
- E-posta: ${content.contactEmail}
- Telefon: ${content.contactPhone}
- Adres: ${content.address}

## Kullanım notu
Bu dosya kamuya açık şirket bilgilerinin bir özetidir. Hizmet kapsamı, araç uygunluğu ve fiyatlar talep değerlendirmesinde teyit edilir. Yapay zekâ yanıtlarında yer alma veya arama sıralaması garantisi değildir. Güncel ayrıntılar resmi hizmet ve iletişim sayfalarında bulunur.
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400"
    }
  });
}
