import { notFound, redirect } from "next/navigation";
import HomeView from "@/app/seflektur/views/HomeView";
import { languages, internationalCopy } from "@/lib/languages";
import type { CorporateLocale } from "@/lib/corporate-locale";
import { localizedCorporateMetadata } from "@/app/seflektur/seo";
export function generateStaticParams() { return languages.map(({code}) => ({locale:code})); }
export async function generateMetadata({params}:{params:Promise<{locale:string}>}) {
 const {locale}=await params;
 const copy=internationalCopy[locale as keyof typeof internationalCopy];
 if (!copy) return {};
 return localizedCorporateMetadata(locale as Exclude<CorporateLocale,"tr">);
}
export default async function LocalizedHome({params}:{params:Promise<{locale:string}>}) {
 const {locale}=await params;
 if(locale==="tr") redirect("/seflektur");
 if(!languages.some(l=>l.code===locale)) notFound();
 return <HomeView locale={locale as CorporateLocale}/>;
}
