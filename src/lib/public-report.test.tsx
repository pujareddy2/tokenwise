import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PublicReportView } from "@/components/PublicReportView";
import { calculateCostEngine } from "@/lib/cost-engine";
import { getActivePricingCatalogue, VERIFIED_QUALITY_TIERS } from "@/lib/cost-engine/catalogue";
import { serializePublicReport } from "@/lib/public-report";
import { createPublicReportUrl, getCanonicalAppUrl } from "@/lib/public-report-url";
import { createDefaultWorkloadLine } from "@/lib/workload";

const id = "00000000-0000-4000-8000-000000000041";
const workloads = [{ ...createDefaultWorkloadLine("public-view"), modelId: "gpt-6.2-sol" }];
const result = calculateCostEngine({
  workloads,
  pricingCatalogue: getActivePricingCatalogue(new Date("2026-12-16T00:00:00.000Z")),
  qualityTiers: VERIFIED_QUALITY_TIERS,
});

function savedRow(extra: Record<string, unknown> = {}) {
  return {
    id,
    created_at: "2026-12-16T12:30:00.000Z",
    workload_input: workloads,
    cost_result: result,
    ...extra,
  };
}

describe("public report serialization", () => {
  it("only exposes allowlisted optimization data and strips private row metadata", () => {
    const report = serializePublicReport(savedRow({
      email: "private@example.test",
      phone: "+1-555-0100",
      company_name: "Private Company",
      user_name: "Private User",
      ip_address: "192.0.2.1",
      private_request_metadata: { secret: "do-not-return" },
    }));
    expect(report).not.toBeNull();
    const html = renderToStaticMarkup(createElement(PublicReportView, { report: report! }));
    for (const privateValue of ["private@example.test", "+1-555-0100", "Private Company", "Private User", "192.0.2.1", "do-not-return"]) {
      expect(JSON.stringify(report)).not.toContain(privateValue);
      expect(html).not.toContain(privateValue);
    }
    expect(report).toMatchObject({ reportId: id, totals: { currentMonthlyUsd: result.totals.currentMonthlyUsd } });
    expect(html).toContain("Workload breakdown");
    expect(html).toContain("Optimization contributions");
    expect(html).toContain("estimate based on the workload inputs");
  });

  it("rejects invalid persisted snapshots rather than exposing partial records", () => {
    expect(serializePublicReport({ ...savedRow(), cost_result: { internal: "bad" } })).toBeNull();
    expect(serializePublicReport({ ...savedRow(), id: "not-a-uuid" })).toBeNull();
  });
});

describe("public report URLs", () => {
  it("builds a share URL from the configured canonical site origin", () => {
    expect(getCanonicalAppUrl("https://reports.example.test/some-path")).toBe("https://reports.example.test");
    expect(createPublicReportUrl(id, "https://reports.example.test")).toBe(`https://reports.example.test/reports/${id}`);
  });

  it("refuses invalid IDs and missing or unsafe canonical configuration", () => {
    expect(createPublicReportUrl("bad", "https://reports.example.test")).toBeNull();
    expect(createPublicReportUrl(id, null)).toBeNull();
    expect(getCanonicalAppUrl("javascript:alert(1)")).toBeNull();
    expect(getCanonicalAppUrl("https://user:password@example.test")).toBeNull();
  });
});
