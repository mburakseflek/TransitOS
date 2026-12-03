import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { submitCarrierApplication } from "@/app/site-actions";
import { createCorporateMetadata } from "@/app/seflektur/seo";
import { PublicLeadControls } from "../PublicLeadControls";

export const metadata = createCorporateMetadata({
  title: "Şeflek Tur Taşımacı Başvurusu | İstanbul Servis İş Ortaklığı",
  description:
    "Şeflek Tur ile çalışmak isteyen taşımacılar için İstanbul servis, turizm ve yolcu taşımacılığı iş ortaklığı başvuru formu.",
  path: "/seflektur/tasimacilar"
});

export default async function CarrierApplicationPage({ searchParams }: { searchParams?: Promise<{ sent?: string;error?:string }> }) {
  const params = await searchParams;
  const sent = params?.sent === "1";

  return (
    <main className="site-page form-site-page">
      <Link className="form-back" href="/seflektur">Şeflek Tur sitesine dön</Link>
      <section className="site-form-shell">
        <div className="site-form-copy">
          <span className="site-eyebrow">Taşımacı başvurusu</span>
          <h1>Şeflek Tur ile çalışmak isteyen taşımacılar için ön kayıt.</h1>
          <p>
            Araç tiplerinizi, çalışma bölgenizi ve iletişim bilgilerinizi paylaşın. Operasyon ekibi uygun ihtiyaçlarda sizinle iletişime geçsin.
          </p>
          {sent ? (
            <div className="success-note">
              <CheckCircle2 size={20} />
              Başvurunuz alındı. Uygun iş birliği ihtiyaçlarında ekibimiz sizinle iletişime geçebilir.
            </div>
          ) : null}
          {params?.error==="validation"?<p role="alert">Lütfen firma, yetkili kişi ve telefon bilgilerinizi kontrol edin.</p>:null}
        </div>

        <form className="site-form-card" action={submitCarrierApplication}>
          <label>
            Firma / şahıs adı
            <input name="companyName" minLength={2} maxLength={180} autoComplete="organization" required placeholder="Örn. ABC Turizm" />
          </label>
          <label>
            Yetkili kişi
            <input name="authorizedPerson" minLength={2} maxLength={180} autoComplete="name" required placeholder="Ad Soyad" />
          </label>
          <label>
            Telefon
            <input name="phone" type="tel" autoComplete="tel" minLength={7} maxLength={40} required placeholder="+90 (5xx) xxx xx xx" />
          </label>
          <label>
            E-posta
            <input name="email" type="email" maxLength={254} autoComplete="email" placeholder="ornek@firma.com" />
          </label>
          <label>
            Çalışma bölgesi
            <input name="city" maxLength={160} placeholder="İstanbul Avrupa Yakası, Beylikdüzü..." />
          </label>
          <label>
            Araç sayısı
            <input name="vehicleCount" maxLength={40} placeholder="Örn. 3" />
          </label>
          <label className="wide">
            Araç tipleri
            <textarea name="vehicleTypes" maxLength={1500} rows={3} placeholder="Sprinter 16+1, Crafter, Transit..." />
          </label>
          <label className="wide">
            Not
            <textarea name="note" maxLength={3000} rows={4} placeholder="Çalışma saatleri, uygun bölgeler, belge durumu..." />
          </label>
          <PublicLeadControls label="Başvuruyu gönder"/>
        </form>
      </section>
    </main>
  );
}
