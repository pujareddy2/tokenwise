import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requestOpenAIResponse: vi.fn(),
  getClientIp: vi.fn(() => "203.0.113.51"),
  reserveIntake: vi.fn(),
  calculateActualIntakeCost: vi.fn(() => 0.001),
  reconcileIntake: vi.fn(),
  IntakeSafetyError: class IntakeSafetyError extends Error {
    constructor(public reason: string) { super(reason); }
  },
}));

vi.mock("@/lib/intake", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/intake")>();
  return { ...actual, requestOpenAIResponse: mocks.requestOpenAIResponse };
});
vi.mock("@/server/intake/safety", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/intake/safety")>();
  return {
    ...actual,
    getClientIp: mocks.getClientIp,
    reserveIntake: mocks.reserveIntake,
    calculateActualIntakeCost: mocks.calculateActualIntakeCost,
    reconcileIntake: mocks.reconcileIntake,
    IntakeSafetyError: mocks.IntakeSafetyError,
  };
});

import HomePage from "@/app/page";
import { POST as intakePost } from "@/app/api/intake/route";
import { POST as reportPost } from "@/app/api/reports/route";
import { POST as leadPost } from "@/app/api/leads/route";
import { createElement as h } from "react";
import { ResultsDashboard } from "@/components/ResultsDashboard";
import { intakeResponseToDrafts, updateWorkloadDraft } from "@/components/WorkloadForm";
import { createPublicReportUrl } from "@/lib/public-report-url";
import { createReportForWorkloads } from "@/lib/reports-client";
import { WorkloadLinesSchema, createDefaultWorkloadLine } from "@/lib/workload";

const reportIds = [
  "00000000-0000-4000-8000-000000000061",
  "00000000-0000-4000-8000-000000000062",
];
const storedReports: Array<Record<string, unknown>> = [];
const storedLeads: Array<Record<string, unknown>> = [];
let nextReportIndex = 0;
let requestCount = 0;

function modelOutput() {
  const fields = {
    provider: "OpenAI",
    modelId: "gpt-6.2-sol",
    monthlyRequests: 1_000,
    averageInputTokens: 1_200,
    averageOutputTokens: 300,
    taskType: "Chat",
    qualityRequirement: "good enough is fine",
    repeatedPrefixShare: 25,
    eligibleRequests: 200,
  };
  return {
    lines: [{
      ...fields,
      inferredFields: [],
      missingFields: [],
      provenance: Object.fromEntries(Object.keys(fields).map((field) => [field, "user-provided"])),
    }],
    warnings: [],
  };
}

function makeSupabaseAndResendFetch() {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname;
    requestCount += 1;

    if (path === "/rest/v1/tokenwise_reports" && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      const report = {
        id: reportIds[nextReportIndex++]!,
        created_at: "2026-12-16T12:30:00.000Z",
        workload_input: body.workload_input,
        cost_result: body.cost_result,
      };
      storedReports.push(report);
      return Response.json([{ id: report.id, created_at: report.created_at }]);
    }

    if (path === "/rest/v1/tokenwise_reports" && init?.method === "GET") {
      const idFilter = url.searchParams.get("id")?.replace(/^eq\./, "");
      const report = storedReports.find((row) => row.id === idFilter);
      if (!report) return Response.json([]);
      return Response.json([{
        ...report,
        email: "private@example.test",
        phone: "+1-555-0101",
        company_name: "Private Corporation",
        ip_hash: "abcdef0123456789-private-hash",
        api_key: "mock-openai-key",
        resend_api_key: "mock-resend-key",
      }]);
    }

    if (path === "/rest/v1/rpc/tokenwise_consume_lead_rate_limit") {
      const body = JSON.parse(String(init?.body)) as { p_ip_hash: string };
      expect(body.p_ip_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(body)).not.toContain("203.0.113.51");
      return Response.json([{ allowed: true, reason: "allowed" }]);
    }

    if (path === "/rest/v1/tokenwise_leads" && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      storedLeads.push(body);
      return Response.json([{ id: "00000000-0000-4000-8000-000000000063", created_at: "2026-12-16T12:31:00.000Z" }]);
    }

    if (url.origin === "https://api.resend.com" && path === "/emails") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.to).toEqual(["owner@example.test"]);
      return Response.json({ id: "mock-resend-accepted-id" }, { status: 200 });
    }

    throw new Error(`Unexpected external request in E2E harness: ${url.origin}${path}`);
  });
}

describe("Day 5 user journey regression", () => {
  beforeEach(() => {
    storedReports.length = 0;
    storedLeads.length = 0;
    nextReportIndex = 0;
    requestCount = 0;
    vi.stubEnv("OPENAI_API_KEY", "mock-openai-key");
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "mock-service-role-key");
    vi.stubEnv("TOKENWISE_INTAKE_IP_HASH_SECRET", "e2e-test-secret-with-at-least-thirty-two-characters");
    vi.stubEnv("RESEND_API_KEY", "mock-resend-key");
    vi.stubEnv("RESEND_FROM_EMAIL", "reports@example.test");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://tokenwise.example.test");
    mocks.reserveIntake.mockResolvedValue({ reservationId: "00000000-0000-4000-8000-000000000064", estimatedUsd: 0.01, maxInputTokens: 20_000, maxOutputTokens: 800 });
    mocks.calculateActualIntakeCost.mockReturnValue(0.001);
    mocks.reconcileIntake.mockResolvedValue(undefined);
    mocks.requestOpenAIResponse.mockResolvedValue({
      status: "completed",
      usage: { input_tokens: 100, output_tokens: 30 },
      output_text: JSON.stringify(modelOutput()),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("runs manual and mocked-AI input through saved results, public sharing, and lead confirmation", async () => {
    const fakeExternalFetch = makeSupabaseAndResendFetch();
    vi.stubGlobal("fetch", fakeExternalFetch);

    // Opening the app yields the existing workload-entry experience.
    const home = renderToStaticMarkup(h(HomePage));
    expect(home).toContain("Understand what your LLM workload really costs");
    expect(home).toContain("Add each recurring LLM workload");

    // Manual workload validates and reaches the actual report API and engine.
    const manual = { ...createDefaultWorkloadLine("e2e-manual"), modelId: "gpt-6.2-sol" };
    const manualWorkloads = WorkloadLinesSchema.parse([manual]);
    const reportApiFetch = async (input: RequestInfo | URL, init?: RequestInit) => reportPost(new Request(new URL(String(input), "https://tokenwise.example.test"), init));
    const manualReport = await createReportForWorkloads(manualWorkloads, reportApiFetch);
    expect(manualReport.reportId).toBe(reportIds[0]);
    expect(manualReport.result.totals.includedWorkloadCount).toBe(1);

    // AI response is mocked; the user reviews and edits before final schema validation.
    const intakeResponse = await intakePost(new Request("https://tokenwise.example.test/api/intake", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "203.0.113.51" },
      body: JSON.stringify({ description: "OpenAI chat API, one thousand requests each month, 1200 input and 300 output tokens, twenty-five percent repeated prefix, two hundred batch-eligible requests, and good enough quality." }),
    }));
    expect(intakeResponse.status).toBe(200);
    const extracted = await intakeResponse.json();
    let drafts = intakeResponseToDrafts(extracted);
    drafts = updateWorkloadDraft(drafts, 0, "averageOutputTokens", 450);
    const reviewedWorkloads = WorkloadLinesSchema.parse(drafts);
    expect(reviewedWorkloads[0]?.averageOutputTokens).toBe(450);
    expect(mocks.requestOpenAIResponse).toHaveBeenCalledOnce();
    expect(mocks.reconcileIntake).toHaveBeenCalledOnce();

    // Server calculates and persists the reviewed workload; client receives the authoritative result.
    const report = await createReportForWorkloads(reviewedWorkloads, reportApiFetch);
    expect(report.reportId).toBe(reportIds[1]);
    expect(report.result.workloads[0]?.currentModelId).toBe("gpt-6.2-sol");
    expect(storedReports[1]?.cost_result).toEqual(JSON.parse(JSON.stringify(report.result)));

    // Dashboard renders the saved result and share action; URL is based on configured canonical origin.
    const dashboardHtml = renderToStaticMarkup(createElement(ResultsDashboard, {
      state: { status: "success", result: report.result, reportId: report.reportId, workloads: reviewedWorkloads, errorMessage: null },
      onEdit: () => undefined,
    }));
    expect(dashboardHtml).toContain("Your optimization overview");
    expect(dashboardHtml).toContain("Share report");
    expect(dashboardHtml).toContain("Get this report by email");
    expect(createPublicReportUrl(report.reportId)).toBe(`https://tokenwise.example.test/reports/${report.reportId}`);

    // Public route renders only the persisted snapshot; private columns injected by the fake DB never escape.
    const { PublicReportContent, generateMetadata } = await import("@/app/reports/[id]/page");
    const publicElement = await PublicReportContent({ params: Promise.resolve({ id: report.reportId }) });
    const publicHtml = renderToStaticMarkup(publicElement);
    const metadata = await generateMetadata({ params: Promise.resolve({ id: report.reportId }) });
    for (const privateValue of ["private@example.test", "+1-555-0101", "Private Corporation", "abcdef0123456789-private-hash", "mock-service-role-key", "mock-openai-key", "mock-resend-key"]) {
      expect(publicHtml).not.toContain(privateValue);
      expect(JSON.stringify(metadata)).not.toContain(privateValue);
    }
    expect(publicHtml).toContain("Current monthly spend");
    expect(publicHtml).toContain("Workload breakdown");

    // Lead API validates, rate limits, persists without IP/financial data, then gets mocked Resend acceptance.
    const leadResponse = await leadPost(new Request("https://tokenwise.example.test/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "203.0.113.51" },
      body: JSON.stringify({ reportId: report.reportId, email: "owner@example.test", companyName: "Private Corporation" }),
    }));
    const leadResult = await leadResponse.json();
    expect(leadResponse.status).toBe(201);
    expect(leadResult.emailAccepted).toBe(true);
    expect(JSON.stringify(leadResult)).not.toContain("owner@example.test");
    expect(storedLeads).toHaveLength(1);
    expect(storedLeads[0]).toMatchObject({ report_id: report.reportId, email: "owner@example.test", company_name: "Private Corporation" });
    expect(storedLeads[0]).not.toHaveProperty("ip");
    expect(storedLeads[0]).not.toHaveProperty("cost_result");
    expect(requestCount).toBeGreaterThanOrEqual(5);
  });
});
