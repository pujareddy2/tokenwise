import { z } from "zod";

const ReportIdSchema = z.string().uuid();

export function isPublicReportId(value: string) {
  return ReportIdSchema.safeParse(value).success;
}

export function getCanonicalAppUrl(configuredUrl = process.env.NEXT_PUBLIC_APP_URL) {
  if (!configuredUrl) return null;
  try {
    const url = new URL(configuredUrl);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function createPublicReportUrl(reportId: string, canonicalUrl = getCanonicalAppUrl()) {
  if (!ReportIdSchema.safeParse(reportId).success || !canonicalUrl) return null;
  const base = getCanonicalAppUrl(canonicalUrl);
  return base ? new URL(`/reports/${reportId}`, base).toString() : null;
}
