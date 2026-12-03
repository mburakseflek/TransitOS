import { corporateHref, corporateSections, type CorporateLocale } from "./corporate-routes";
export const corporateOrigin="https://www.seflektur.com";
export const seoLocales:CorporateLocale[]=["tr","eng","de","es","it","fr","zh"];
export const languageTags:Record<CorporateLocale,string>={tr:"tr-TR",eng:"en",de:"de",es:"es",it:"it",fr:"fr",zh:"zh-Hans"};
export function corporateAlternates(path:string){
  const localizable=path==="/seflektur"||Object.values(corporateSections).some(section=>path===`/seflektur/${section}`);
  const languages:Record<string,string>={"tr-TR":corporateOrigin+path,"x-default":corporateOrigin+path};
  if(localizable)for(const locale of seoLocales)languages[languageTags[locale]]=corporateOrigin+corporateHref(locale,path);
  return languages;
}
export const keywordGroups:Record<string,string[]>={
  "/seflektur":["İstanbul personel servisi","İstanbul okul servisi","İstanbul VIP transfer","Şeflek Tur"],
  "/seflektur/hizmetler":["İstanbul yolcu taşımacılığı","kurumsal servis hizmetleri","personel taşımacılığı","turizm ve organizasyon taşımacılığı"],
  "/seflektur/hizmetler/personel-servisi":["İstanbul personel servisi","vardiyalı personel taşımacılığı","şirket servis hizmeti","personel servisi teklif"],
  "/seflektur/hizmetler/okul-servisi":["İstanbul okul servisi","öğrenci taşımacılığı","okul servis planlama"],
  "/seflektur/hizmetler/vip-transfer":["İstanbul VIP transfer","özel transfer","otel transferi"],
  "/seflektur/hizmetler/havalimani-transferi":["İstanbul havalimanı transferi","Sabiha Gökçen transfer","özel havalimanı transferi"],
  "/seflektur/hizmetler/turizm-organizasyon":["İstanbul organizasyon taşımacılığı","turizm taşımacılığı","etkinlik ulaşım planlama"],
  "/seflektur/filo":["kurumsal servis araçları","minibüs ve otobüs filosu","İstanbul servis filosu"],
  "/seflektur/vip":["İstanbul VIP araç","VIP transfer araçları","şoförlü özel transfer"],
  "/seflektur/iletisim":["Şeflek Tur iletişim","Esenyurt servis firması","İstanbul ulaşım teklifi"]
};
// JSON embedded in a script must never contain literal HTML closing tags.
export function jsonLdStringify(value:unknown){return JSON.stringify(value).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026");}
