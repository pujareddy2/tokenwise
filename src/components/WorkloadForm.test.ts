import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntakeErrorResponseSchema, IntakeResponseSchema } from "@/lib/intake";
import { IntakeModeNotice, WorkloadForm, intakeResponseToDrafts, updateWorkloadDraft } from "@/components/WorkloadForm";
import { getActivePricingCatalogue, VERIFIED_QUALITY_TIERS } from "@/lib/cost-engine/catalogue";
import { calculateCostEngine } from "@/lib/cost-engine";
import { ReportSubmissionGate, createReportForWorkloads, reportSubmitButtonLabel } from "@/lib/reports-client";
import { createDefaultWorkloadLine } from "@/lib/workload";

const reportId = "00000000-0000-4000-8000-000000000020";

function reportResult(line = createDefaultWorkloadLine("report-test")) {
  return calculateCostEngine({
    workloads: [{ ...line, modelId: "gpt-6.2-sol" }],
    pricingCatalogue: getActivePricingCatalogue(new Date("2026-12-16T00:00:00.000Z")),
    qualityTiers: VERIFIED_QUALITY_TIERS,
  });
}

function reportFetch(result = reportResult()) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(input).toBe("/api/reports");
    expect(init?.method).toBe("POST");
    return Response.json({
      reportId,
      createdAt: "2026-12-16T00:00:00.000Z",
      result,
    }, { status: 201 });
  };
}

const extractedResponse = {
  lines: [{
    id: "intake-1",
    provider: "OpenAI" as const,
    modelId: "gpt-6.3-astra",
    monthlyRequests: 12000,
    averageInputTokens: 800,
    averageOutputTokens: null,
    taskType: "Chat" as const,
    qualityRequirement: "good enough is fine" as const,
    repeatedPrefixShare: 20,
    eligibleRequests: 3000,
    inferredFields: ["taskType" as const],
    missingFields: ["averageOutputTokens" as const],
    provenance: {
      provider: "user-provided" as const,
      modelId: "user-provided" as const,
      monthlyRequests: "user-provided" as const,
      averageInputTokens: "user-provided" as const,
      averageOutputTokens: "missing" as const,
      taskType: "inferred" as const,
      qualityRequirement: "user-provided" as const,
      repeatedPrefixShare: "user-provided" as const,
      eligibleRequests: "user-provided" as const,
    },
  }],
  warnings: ["Review inferred and missing fields."],
};

describe("AI intake workload-form integration", () => {
  it("keeps the description and extract action disabled until hydration completes", () => {
    const form = renderToStaticMarkup(createElement(WorkloadForm));

    expect(form).toMatch(/<textarea[^>]*id="intake-description"[^>]*disabled=""/);
    expect(form).toContain("Preparing your saved workload…");
    expect(form).toMatch(/<button type="button"[^>]*disabled=""[^>]*>Preparing form…<\/button>/);
  });

  it("visibly labels mock extraction as development-only and non-AI", () => {
    const notice = renderToStaticMarkup(createElement(IntakeModeNotice, { mode: "mock" }));

    expect(notice).toContain("DEVELOPMENT MOCK MODE");
    expect(notice).toContain("no OpenAI request or API credit is used");
  });

  it("populates editable drafts from a validated extraction without inventing missing values", () => {
    const parsed = IntakeResponseSchema.parse(extractedResponse);
    const [draft] = intakeResponseToDrafts(parsed);

    expect(draft).toMatchObject({
      id: "intake-1",
      provider: "OpenAI",
      modelId: "gpt-6.3-astra",
      monthlyRequests: 12000,
      averageOutputTokens: null,
      missingFields: ["averageOutputTokens"],
      inferredFields: ["taskType"],
    });
  });

  it("creates one editable workload row for each distinct extracted workload", () => {
    const first = extractedResponse.lines[0];
    const response = IntakeResponseSchema.parse({
      lines: [
        { ...first, id: "intake-1" },
        {
          ...first,
          id: "intake-2",
          modelId: "gpt-6.2-sol",
          monthlyRequests: 15000,
          averageInputTokens: 2000,
          taskType: "Summarisation",
          averageOutputTokens: 600,
          missingFields: [],
          provenance: { ...first.provenance, averageOutputTokens: "user-provided" as const },
        },
        {
          ...first,
          id: "intake-3",
          modelId: "gpt-6.1-terra",
          monthlyRequests: 10000,
          averageInputTokens: 1800,
          taskType: "Code Generation",
          averageOutputTokens: 700,
          missingFields: [],
          provenance: { ...first.provenance, averageOutputTokens: "user-provided" as const },
        },
      ],
      warnings: [],
    });

    const drafts = intakeResponseToDrafts(response);

    expect(drafts).toHaveLength(3);
    expect(drafts.map(({ id, monthlyRequests, taskType, averageOutputTokens }) => ({ id, monthlyRequests, taskType, averageOutputTokens }))).toEqual([
      { id: "intake-1", monthlyRequests: 12000, taskType: "Chat", averageOutputTokens: null },
      { id: "intake-2", monthlyRequests: 15000, taskType: "Summarisation", averageOutputTokens: 600 },
      { id: "intake-3", monthlyRequests: 10000, taskType: "Code Generation", averageOutputTokens: 700 },
    ]);
  });

  it("allows extracted values to be edited before final workload validation", () => {
    const drafts = intakeResponseToDrafts(IntakeResponseSchema.parse(extractedResponse));
    const edited = updateWorkloadDraft(drafts, 0, "averageOutputTokens", 450);

    expect(edited[0]?.averageOutputTokens).toBe(450);
    expect(edited[0]?.monthlyRequests).toBe(12000);
  });

  it("sends a valid manual workload to the report API and uses its authoritative result", async () => {
    const manualLine = { ...createDefaultWorkloadLine("manual-1"), modelId: "gpt-6.2-sol" };
    const responseResult = reportResult(manualLine);
    const fetchImpl = vi.fn(reportFetch(responseResult));
    const report = await createReportForWorkloads([manualLine], fetchImpl);

    expect(report.reportId).toBe(reportId);
    expect(report.result).toEqual(JSON.parse(JSON.stringify(responseResult)));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["workloads"]);
    expect(body.workloads).toEqual([manualLine]);
  });

  it("submits reviewed and edited AI workload values and accepts only the server result", async () => {
    const drafts = intakeResponseToDrafts(IntakeResponseSchema.parse(extractedResponse));
    const reviewed = updateWorkloadDraft(
      updateWorkloadDraft(drafts, 0, "modelId", "gpt-6.2-sol"),
      0,
      "averageOutputTokens",
      450,
    );
    const fetchImpl = vi.fn(reportFetch(reportResult({ ...createDefaultWorkloadLine("intake-1"), modelId: "gpt-6.2-sol", averageOutputTokens: 450 })));
    const report = await createReportForWorkloads(reviewed, fetchImpl);

    expect(report.reportId).toBe(reportId);
    expect(report.result.workloads[0]?.currentModelId).toBe("gpt-6.2-sol");
    const submitted = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)) as { workloads: Array<{ averageOutputTokens: number }> };
    expect(submitted.workloads[0]?.averageOutputTokens).toBe(450);
  });

  it("prevents report creation for missing, invalid, or empty workload data", async () => {
    const drafts = intakeResponseToDrafts(IntakeResponseSchema.parse(extractedResponse));
    const fetchImpl = vi.fn(reportFetch());

    await expect(createReportForWorkloads(drafts, fetchImpl)).rejects.toThrow(/highlighted workload fields/);
    await expect(createReportForWorkloads([], fetchImpl)).rejects.toThrow(/highlighted workload fields/);
    await expect(createReportForWorkloads([{ ...createDefaultWorkloadLine("bad"), monthlyRequests: -1 }], fetchImpl)).rejects.toThrow(/highlighted workload fields/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not send calculated fields and fails cleanly on API or malformed response errors", async () => {
    const line = { ...createDefaultWorkloadLine("manual-2"), modelId: "gpt-6.2-sol" };
    const failedFetch = async () => Response.json({ code: "report_unavailable", message: "Report save is unavailable." }, { status: 503 });
    await expect(createReportForWorkloads([line], failedFetch)).rejects.toThrow("Report save is unavailable.");

    const malformedFetch = async () => Response.json({ reportId, createdAt: "bad", result: { totals: {} } }, { status: 201 });
    await expect(createReportForWorkloads([line], malformedFetch)).rejects.toThrow("invalid response");
  });

  it("blocks duplicate submissions while a report request is in progress", () => {
    const gate = new ReportSubmissionGate();

    expect(gate.acquire()).toBe(true);
    expect(gate.acquire()).toBe(false);
    gate.release();
    expect(gate.acquire()).toBe(true);
  });

  it("shows saving and saved states without presenting a failed report as persisted", () => {
    expect(reportSubmitButtonLabel(true, null)).toBe("Saving report…");
    expect(reportSubmitButtonLabel(false, reportId)).toBe("Report saved · edit to recalculate");
    expect(reportSubmitButtonLabel(false, null)).toBe("Calculate optimization");
  });

  it("keeps missing extraction fields visible as incomplete drafts", () => {
    const drafts = intakeResponseToDrafts(IntakeResponseSchema.parse(extractedResponse));

    expect(drafts[0]?.missingFields).toEqual(["averageOutputTokens"]);
    expect(drafts[0]?.averageOutputTokens).toBeNull();
  });

  it("rejects invalid extraction responses before form population", () => {
    const invalid = { ...extractedResponse, lines: [{ ...extractedResponse.lines[0], modelId: "not-in-catalogue" }] };

    expect(IntakeResponseSchema.safeParse(invalid).success).toBe(false);
  });

  it("recognizes API errors so the existing manual form can remain available", () => {
    const error = IntakeErrorResponseSchema.parse({
      fallback: true,
      code: "ai_unavailable",
      message: "AI intake is not configured.",
    });

    expect(error.fallback).toBe(true);
    expect(error.message).toContain("not configured");
    const form = renderToStaticMarkup(createElement(WorkloadForm));
    expect(form).toContain("Add workload");
    expect(form).toContain("Calculate optimization");
    expect(form).toContain("Describe your workload");
    expect(form).toContain("Preparing your saved workload…");
    expect(form).toContain("Preparing form…");
  });
});
