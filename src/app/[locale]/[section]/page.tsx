import { notFound, redirect } from "next/navigation";
import { languages, internationalCopy } from "@/lib/languages";
import { type CorporateLocale, corporateSections } from "@/lib/corporate-locale";
import { languagePath } from "@/lib/language-path";
import ServicesView from "@/app/seflektur/views/ServicesView";
import FleetView from "@/app/seflektur/views/FleetView";
import ContactView from "@/app/seflektur/views/ContactView";
import VipView from "@/app/seflektur/views/VipView";
import PrivilegesView from "@/app/seflektur/views/PrivilegesView";
import StandardsView from "@/app/seflektur/views/StandardsView";
import ReferencesView from "@/app/seflektur/views/ReferencesView";
import type { Route } from "next";
import { localizedCorporateMetadata } from "@/app/seflektur/seo";
const views={services:ServicesView,fleet:FleetView,contact:ContactView,vip:VipView,privileges:PrivilegesView,standards:StandardsView,references:ReferencesView};
export function generateStaticParams() { return languages.flatMap(({code})=>Object.keys(corporateSections).map(section=>({locale:code,section}))); }
export async function generateMetadata({params}:{params:Promise<{locale:string;section:string}>}) {
 const {locale,section}=await params;const copy=internationalCopy[locale as keyof typeof internationalCopy];
 if(!copy || !Object.hasOwn(views,section)) return {};
 return localizedCorporateMetadata(locale as Exclude<CorporateLocale,"tr">,section as keyof typeof corporateSections);
}
export default async function LocalizedSection({params}:{params:Promise<{locale:string;section:string}>}) {
 const {locale,section}=await params;if(!Object.hasOwn(views,section)||!languages.some(l=>l.code===locale)) notFound();
 if(locale==="tr") redirect(languagePath("tr","/tr/"+section) as Route);
 const View=views[section as keyof typeof views];return <View locale={locale as CorporateLocale}/>;
}
