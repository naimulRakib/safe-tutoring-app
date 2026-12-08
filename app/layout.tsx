import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css"; // This imports your Tailwind styles

const inter = Inter({ subsets: ["latin"] });

export const viewport: Viewport = { themeColor: "#050505" };

export const metadata: Metadata = {
  title: "ScholarGrid — find a home tutor in Dhaka",
  description: "Students post a tuition request, matching tutors apply, you choose.",
  applicationName: "ScholarGrid",
  appleWebApp: { capable: true, title: "ScholarGrid", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={inter.className}>
        {children}
      </body>
    </html>
  );
}