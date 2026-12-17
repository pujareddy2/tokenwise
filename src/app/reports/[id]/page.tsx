import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PublicReportView } from "@/components/PublicReportView";
import { createPublicReportUrl, isPublicReportId } from "@/lib/public-report-url";
import { getPublicReportById } from "@/server/reports/store";

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type ReportPageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: ReportPageProps): Promise<Metadata> {
  "use cache";
  const { id } = await params;
  if (!isPublicReportId(id)) {
    return {
      title: "Report not found | TokenWise",
      description: "This TokenWise report is unavailable.",
      robots: { index: false, follow: false },
    };
  }
  const report = await getPublicReportById(id);
  if (!report) {
    return {
      title: "Report not found | TokenWise",
      description: "This TokenWise report is unavailable.",
      robots: { index: false, follow: false },
    };
  }

  const title = `TokenWise savings report · ${USD.format(report.totals.monthlySavingsUsd)} estimated monthly savings`;
  const description = `An estimated LLM cost report: ${USD.format(report.totals.currentMonthlyUsd)} current monthly spend and ${USD.format(report.totals.optimizedMonthlyUsd)} optimized monthly spend.`;
  const canonicalUrl = createPublicReportUrl(report.reportId);
  const imageUrl = canonicalUrl ? `${canonicalUrl}/opengraph-image` : undefined;

  return {
    title,
    description,
    ...(canonicalUrl ? { alternates: { canonical: canonicalUrl } } : {}),
    openGraph: {
      type: "website",
      siteName: "TokenWise",
      title,
      description,
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      ...(imageUrl ? { images: [{ url: imageUrl, width: 1200, height: 630, alt: "TokenWise cost optimization estimate" }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(imageUrl ? { images: [imageUrl] } : {}),
    },
  };
}

export default function PublicReportPage({ params }: ReportPageProps) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl px-5 py-12 text-zinc-600">Loading shared estimate…</main>}>
      <PublicReportContent params={params} />
    </Suspense>
  );
}

export async function PublicReportContent({ params }: ReportPageProps) {
  const { id } = await params;
  if (!isPublicReportId(id)) notFound();
  const report = await getPublicReportById(id);
  if (!report) notFound();
  return <PublicReportView report={report} />;
}
