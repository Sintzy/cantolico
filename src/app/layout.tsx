import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Instrument_Serif, DM_Sans } from "next/font/google";
import Script from "next/script";

const instrumentSerif = Instrument_Serif({ subsets: ["latin"], variable: "--font-cormorant", weight: "400", style: ["normal","italic"], display: "swap" });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });
import AuthSessionProvider from "@/components/SessionProvider";
import Navbar from "@/components/Navbar";
import { Toaster } from "@/components/ui/sonner";
import Footer from "@/components/Footer";
import { ConfirmDialogHost } from "@/components/ui/confirm";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import EmailVerificationBanner from "@/components/EmailVerificationBanner";
import AnnouncementPopup from "@/components/AnnouncementPopup";
import { buildMetadata } from "@/lib/seo";
import { Analytics } from "@vercel/analytics/next";

export const metadata: Metadata = buildMetadata({
  title: "Cantólico",
  description: "Biblioteca de cânticos católicos com letras, acordes e partituras em português.",
  path: "/",
  type: "website",
});

export const viewport: Viewport = {
  themeColor: '#1e40af',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-PT" suppressHydrationWarning className={`${instrumentSerif.variable} ${dmSans.variable}`}>
      <head />
      <body className={`${dmSans.className} flex flex-col min-h-screen antialiased`}>
        <Script
          defer
          src="https://analytics.avelentis.me/script.js"
          data-website-id="91110ae1-32f4-4053-906d-7d063d24d07e"
          strategy="afterInteractive"
        />
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-stone-900 focus:px-4 focus:py-3 focus:text-sm focus:font-medium focus:text-white"
        >
          Saltar para o conteúdo
        </a>
        <ThemeProvider>
          <AuthSessionProvider>
            <Navbar />
            <div className="h-16" />
            <EmailVerificationBanner />
            <main id="conteudo" tabIndex={-1} className="flex-1 outline-none">
              {children}
            </main>
            <AnnouncementPopup />
            <ConfirmDialogHost />
            <Toaster />
            <Footer />
            <Analytics />
          </AuthSessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
