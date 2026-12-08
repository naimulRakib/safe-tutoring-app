import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Bengali } from "next/font/google";
import { getLang } from "@/lib/i18n/server";
import { LangProvider } from "@/app/component/LangProvider";
import "./globals.css"; // This imports your Tailwind styles

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
// Bangla text falls back to this (Inter has no Bangla letters).
const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-bengali" });

export const viewport: Viewport = { themeColor: "#050505" };

export const metadata: Metadata = {
  title: "ScholarGrid — find a home tutor in Dhaka",
  description: "Students post a tuition request, matching tutors apply, you choose.",
  applicationName: "ScholarGrid",
  appleWebApp: { capable: true, title: "ScholarGrid", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const lang = await getLang();
  return (
    <html lang={lang}>
      <body className={`${inter.variable} ${bengali.variable}`} style={{ fontFamily: "var(--font-inter), var(--font-bengali), system-ui, sans-serif" }}>
        <LangProvider lang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}