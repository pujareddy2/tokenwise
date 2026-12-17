import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getCanonicalAppUrl } from "@/lib/public-report-url";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const canonicalAppUrl = getCanonicalAppUrl();

export const metadata: Metadata = {
  ...(canonicalAppUrl ? { metadataBase: new URL(canonicalAppUrl) } : {}),
  title: "TokenWise — LLM Cost Optimizer",
  description:
    "Analyze LLM API workloads and uncover deterministic savings across model downgrades, prompt caching, batch pricing, routing, and committed capacity.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900">
        {children}
      </body>
    </html>
  );
}
