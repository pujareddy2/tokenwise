import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateCostEngine } from "@/lib/cost-engine";
import { getActivePricingCatalogue, VERIFIED_QUALITY_TIERS } from "@/lib/cost-engine/catalogue";
import { serializePublicReport } from "@/lib/public-report";
import { createDefaultWorkloadLine } from "@/lib/workload";

const { getReport, imageResponse, notFound } = vi.hoisted(() => ({
  getReport: vi.fn(),
  imageResponse: vi.fn(),
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
}));

vi.mock("@/server/reports/store", () => ({ getPublicReportById: getReport }));
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(public element: unknown, public options: unknown) { imageResponse(element, options); }
  },
}));

const id = "00000000-0000-4000-8000-000000000041";
const workload = { ...createDefaultWorkloadLine("metadata-report"), modelId: "gpt-6.2-sol" };
const result = calculateCostEngine({
  workloads: [workload],
  pricingCatalogue: getActivePricingCatalogue(new Date("2026-12-16T00:00:00.000Z")),
  qualityTiers: VERIFIED_QUALITY_TIERS,
});
const publicReport = serializePublicReport({
  id,
  created_at: "2026-12-16T12:30:00.000Z",
  workload_input: [workload],
  cost_result: result,
  email: "private@example.test",
  company_name: "Private Company",
});

describe("public report page and Open Graph image", () => {
  afterEach(() => vi.unstubAllEnvs());

  beforeEach(() => {
    vi.clearAllMocks();
    getReport.mockResolvedValue(publicReport);
  });

  it("renders the saved server result and creates metadata without private information", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://reports.example.test");
    const page = await import("./page");
    const metadata = await page.generateMetadata({ params: Promise.resolve({ id }) });
    expect(metadata.title).toContain("TokenWise savings report");
    expect(JSON.stringify(metadata)).not.toContain("private@example.test");
    expect(JSON.stringify(metadata)).not.toContain("Private Company");
    expect(metadata.openGraph?.images).toBeDefined();
    expect(metadata.alternates?.canonical).toBe(`https://reports.example.test/reports/${id}`);

    const element = await page.PublicReportContent({ params: Promise.resolve({ id }) });
    const html = renderToStaticMarkup(element as ReturnType<typeof createElement>);
    expect(html).toContain("Estimated monthly savings");
    expect(html).toContain("Current model");
    expect(getReport).toHaveBeenCalledWith(id);
  });

  it("returns not-found for missing reports and invalid identifiers", async () => {
    const page = await import("./page");
    getReport.mockResolvedValueOnce(null);
    await expect(page.PublicReportContent({ params: Promise.resolve({ id }) })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(page.PublicReportContent({ params: Promise.resolve({ id: "invalid" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getReport).toHaveBeenCalledTimes(1);
  });

  it("generates a branded summary image for a saved report and rejects missing or invalid reports", async () => {
    const og = await import("./opengraph-image");
    const image = await og.default({ params: Promise.resolve({ id }) });
    expect(image).toBeDefined();
    expect(imageResponse).toHaveBeenCalledOnce();
    const [tree, options] = imageResponse.mock.calls[0] ?? [];
    expect(JSON.stringify(tree)).toContain("TokenWise");
    expect(JSON.stringify(tree)).toContain("Estimated savings");
    expect(options).toMatchObject({ width: 1200, height: 630 });

    await expect(og.default({ params: Promise.resolve({ id: "invalid" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    getReport.mockResolvedValueOnce(null);
    await expect(og.default({ params: Promise.resolve({ id }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
