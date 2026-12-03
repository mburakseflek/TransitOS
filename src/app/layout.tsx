import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
import { languageTags } from "@/lib/corporate-seo";
import type { CorporateLocale } from "@/lib/corporate-routes";
import { CorporateTransitOSEntry } from "@/app/components/CorporateTransitOSEntry";
import { InteractionGuards } from "@/app/components/InteractionGuards";
import { InteractionEffects } from "@/app/components/InteractionEffects";
import { GlobalOperationOverlay } from "@/app/components/GlobalOperationOverlay";
import { RouteLoadingOverlay } from "@/app/components/RouteLoadingOverlay";
import { RuntimeRecovery } from "@/app/components/RuntimeRecovery";
import "./globals.css";
import "./presentation.css";
import "./transitos-workspace.css";
import "./surface-fixes.css";

export const metadata: Metadata = {
  title: "Şeflek Tur Turizm & Yolcu Taşımacılığı",
  description: "Şeflek Tur kurumsal tanıtım sitesi ve TransitOS operasyon platformu",
  manifest: "/manifest.webmanifest",
  applicationName: "SeflekTur TransitOS",
  appleWebApp: {
    capable: true,
    title: "SeflekTur TransitOS",
    statusBarStyle: "default"
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/app-icon-512.png", sizes: "512x512", type: "image/png" }
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }
    ]
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light",
  themeColor: "#F6F9FC"
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale=(await headers()).get("x-corporate-locale")||"tr";
  const language=languageTags[locale as CorporateLocale]||"tr-TR";
  return (
    <html lang={language} className="light" style={{ colorScheme: "light" }}>
      <body>
        <RuntimeRecovery />
        <CorporateTransitOSEntry />
        <Suspense fallback={null}>
          <RouteLoadingOverlay />
        </Suspense>
        <GlobalOperationOverlay />
        <InteractionGuards />
        <InteractionEffects />
        {children}
      </body>
    </html>
  );
}
