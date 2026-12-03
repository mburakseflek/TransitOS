const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {corporateAlternates,languageTags,seoLocales,jsonLdStringify}=require('../src/lib/corporate-seo.ts');
const {corporateHref,corporateSections}=require('../src/lib/corporate-routes.ts');
const {safeInternalPath}=require('../src/lib/safe-navigation.ts');
const {serviceLeadSchema}=require('../src/lib/public-leads.ts');
assert.equal(JSON.parse(jsonLdStringify({text:'</script><script>alert(1)</script>'})).text,'</script><script>alert(1)</script>');
assert.ok(!jsonLdStringify({text:'</script>'}).includes('<'));
for(const path of ['//evil.test','/\\evil.test','/\nredirect','https://evil.test'])assert.equal(safeInternalPath(path),'/transitos/dashboard');
assert.equal(safeInternalPath('/transitos/projects?month=12'),'/transitos/projects?month=12');
assert.ok(!serviceLeadSchema.safeParse({companyName:'x'}).success);
const base=process.env.TRANSITOS_TEST_URL||'http://127.0.0.1:3100';
async function main(){
 let count=0;
 for(const path of ['/seflektur',...Object.values(corporateSections).map(s=>`/seflektur/${s}`)]){
  for(const locale of seoLocales){
   const localPath=corporateHref(locale,path);
   const response=await fetch(base+localPath);assert.equal(response.status,200,localPath);
   const html=await response.text();
   assert.ok(html.includes(`<html lang="${languageTags[locale]}"`),`HTML language: ${localPath}`);
   assert.ok(html.includes(`rel="canonical" href="https://www.seflektur.com${localPath}"`),`Canonical: ${localPath}`);
   for(const [lang,url]of Object.entries(corporateAlternates(path)))assert.ok(html.includes(`hrefLang="${lang}" href="${url}"`),`Alternate ${lang}: ${localPath}`);
   assert.equal((html.match(/<h1\b/g)||[]).length,1,localPath);
   assert.ok(!html.includes('Sayfa görüntülenemedi'),localPath);
   if(localPath==='/seflektur'){
    for(const slug of ['personel-servisi','okul-servisi','havalimani-transferi','turizm-organizasyon'])
     assert.ok(html.includes(`href="/seflektur/hizmetler/${slug}"`),`Homepage service link: ${slug}`);
    const schemas=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match=>JSON.parse(match[1]));
    const catalog=schemas.find(schema=>schema.hasOfferCatalog)?.hasOfferCatalog;
    assert.equal(catalog?.itemListElement.length,5);
    for(const offer of catalog.itemListElement)assert.equal(offer.itemOffered['@id'],offer.itemOffered.url+'#service');
   }
   for(const script of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))JSON.parse(script[1]);
   count++;
  }
 }
 for(const slug of ['personel-servisi','okul-servisi','vip-transfer','havalimani-transferi','turizm-organizasyon']){
  const response=await fetch(`${base}/seflektur/hizmetler/${slug}`);assert.equal(response.status,200,slug);
  const html=await response.text();assert.ok(html.includes('FAQPage'),slug);assert.ok(html.includes('<details'),slug);assert.ok(html.includes(`hizmet=${slug}`),slug);
 }
 const sitemap=await(await fetch(base+'/sitemap.xml')).text();
 const urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
 assert.equal(urls.length,new Set(urls).size);assert.ok(urls.some(u=>u.endsWith('/havalimani-transferi')));assert.ok(!urls.some(u=>/^\/(transitos|site-admin)(\/|$)/.test(new URL(u).pathname)));
 for(const path of ['/login','/transitos/dashboard','/site-admin','/history']){
  const response=await fetch(base+path,{redirect:'manual'});assert.ok(response.headers.get('x-robots-tag')?.includes('noindex'),path);assert.ok(response.headers.get('cache-control')?.includes('no-store'),path);
 }
 const malformed=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:'{'});assert.equal(malformed.status,400);
 const cross=await fetch(base+'/api/auth/login',{method:'POST',headers:{origin:'https://evil.test','content-type':'application/json'},body:'{}'});assert.equal(cross.status,403);
 console.log(`PASS SEO: ${count} language pages, 5 service guides, ${urls.length} sitemap URLs, JSON-LD safety, redirects, private indexing and login validation`);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
