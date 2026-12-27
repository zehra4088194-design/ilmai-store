import type { Metadata, Viewport } from "next";
import { StoreApp } from "@/components/store/store-app";
import { Inter } from "next/font/google";
import "./globals.css";
import "./boutique.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const viewport: Viewport = { themeColor: "#ffffff", viewportFit: "cover" };

export const metadata: Metadata = {
  appleWebApp: { capable: true, title: "IlmAI Store", statusBarStyle: "default" },
  title: "IlmAI Store | Books, Study Notes, Tech & Apps in Pakistan",
  description: "Shop IlmAI study notes, books, everyday tech and digital tools in Pakistan. Browse by subject or compare products in PKR.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_STORE_URL ?? "https://ilmai.store"),

  openGraph: {
    title: "IlmAI Store | Books, Study Notes, Tech & Apps in Pakistan",
    description: "Shop IlmAI study notes, books, everyday tech and digital tools in Pakistan. Browse by subject or compare products in PKR.",
    type: "website",
    url: process.env.NEXT_PUBLIC_STORE_URL ?? "https://ilmai.store",
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}<StoreApp /></body>
    </html>
  );
}
