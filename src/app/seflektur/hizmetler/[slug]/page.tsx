import Link from "next/link";
import { notFound } from "next/navigation";
import { servicePages,serviceFaqs } from "../service-pages";
import { createCorporateMetadata, createServiceJsonLd } from "../../seo";
import { SiteHeader, PageHero, SiteFooter } from "../../SiteChrome";
import { readSiteContent } from "@/lib/site-content";

export function generateStaticParams() { return servicePages.map(({slug})=>({slug})); }
export async function generateMetadata({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;
  const service=servicePages.find(item=>item.slug===slug);
  return service ? createCorporateMetadata({title:service.title+" | Şeflek Tur",description:service.intro,path:"/seflektur/hizmetler/"+slug,image:service.image}) : {};
}
export default async function ServicePage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;
  const service=servicePages.find(item=>item.slug===slug);
  if(!service) notFound();
  const content=await readSiteContent();
  const schema=createServiceJsonLd({name:service.title,description:service.intro,path:"/seflektur/hizmetler/"+slug,image:service.image});
  const questions=serviceFaqs[slug]||[];
  const faqSchema={"@context":"https://schema.org","@type":"FAQPage",mainEntity:questions.map(item=>({"@type":"Question",name:item.question,acceptedAnswer:{"@type":"Answer",text:item.answer}}))};
  return <main className="new-site-page paged-site corp-v2">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLdStringify(schema).replace(/</g,"\\u003c")}} />
    <SiteHeader />
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLdStringify(faqSchema)}}/>
    <PageHero eyebrow="Şeflek Tur hizmetleri" title={service.title} body={service.intro} imageUrl={service.image}>
      <div className="new-hero-actions"><Link className="new-primary" href={{pathname:"/seflektur/teklif",query:{hizmet:slug}}}>Teklif talep edin</Link><Link className="new-secondary" href="/seflektur/hizmetler">Tüm hizmetler</Link></div>
    </PageHero>
    <section className="service-guide"><div>{service.sections.map(([title,body])=><article key={title}><h2>{title}</h2><p>{body}</p></article>)}</div>
      <aside><h2>Teklif için hazırlayın</h2><ul>{service.needs.map(item=><li key={item}>{item}</li>)}</ul><Link href={{pathname:"/seflektur/teklif",query:{hizmet:slug}}}>Hizmet talebi oluşturun →</Link><p>Hizmet kapsamı ve uygunluk, talebiniz değerlendirildikten sonra netleştirilir.</p></aside>
    </section>
    <section className="service-guide service-discovery"><div><h2>Sık sorulan sorular</h2>{questions.map(item=><details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</div><aside><h2>Diğer ulaşım ihtiyaçları</h2><nav aria-label="İlgili hizmetler">{servicePages.filter(item=>item.slug!==slug).map(item=><Link key={item.slug} href={`/seflektur/hizmetler/${item.slug}`}>{item.title}</Link>)}</nav><Link href="/seflektur/standartlar">Belge ve operasyon yaklaşımımız</Link><Link href="/seflektur/iletisim">İletişim bilgileri</Link></aside></section>
    <SiteFooter tickerItems={content.tickerItems} />
  </main>;
}
import { jsonLdStringify } from "@/lib/corporate-seo";
