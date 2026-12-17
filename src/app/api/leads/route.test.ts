import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({
  getClientIp: vi.fn(),
  consumeLeadRateLimit: vi.fn(),
  persistLead: vi.fn(),
  getPublicReportById: vi.fn(),
  sendLeadConfirmationEmail: vi.fn(),
  LeadStoreError: class extends Error { constructor(public reason: string) { super(reason); } },
}));

vi.mock("@/server/intake/safety", () => ({ getClientIp: mocks.getClientIp }));
vi.mock("@/server/leads/store", () => ({
  consumeLeadRateLimit: mocks.consumeLeadRateLimit,
  persistLead: mocks.persistLead,
  LeadStoreError: mocks.LeadStoreError,
}));
vi.mock("@/server/reports/store", () => ({ getPublicReportById: mocks.getPublicReportById }));
vi.mock("@/server/leads/email", () => ({ sendLeadConfirmationEmail: mocks.sendLeadConfirmationEmail }));

import { POST } from "@/app/api/leads/route";

const reportId = "00000000-0000-4000-8000-000000000051";
const lead = {
  reportId,
  email: "user@example.test",
  companyName: "Example Co",
  jobRole: "Engineering",
  monthlySpendBand: "1k_10k",
};

function makeRequest(body: unknown, contentLength?: string) {
  const headers = new Headers({ "content-type": "application/json", "x-vercel-forwarded-for": "203.0.113.15" });
  if (contentLength) headers.set("content-length", contentLength);
  return new Request("https://tokenwise.example.test/api/leads", { method: "POST", headers, body: JSON.stringify(body) });
}

describe("POST /api/leads", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://tokenwise.example.test");
    mocks.getClientIp.mockReturnValue("203.0.113.15");
    mocks.consumeLeadRateLimit.mockResolvedValue(undefined);
    mocks.getPublicReportById.mockResolvedValue({ reportId });
    mocks.persistLead.mockResolvedValue({ id: "00000000-0000-4000-8000-000000000052", created_at: "2026-12-16T12:00:00.000Z" });
    mocks.sendLeadConfirmationEmail.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("rate limits, verifies the saved report, persists validated fields, then requests confirmation", async () => {
    const response = await POST(makeRequest(lead));
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(payload).toEqual({
      success: true,
      emailAccepted: true,
      message: "Your details were saved, and the confirmation email was accepted for delivery.",
    });
    expect(mocks.consumeLeadRateLimit).toHaveBeenCalledWith("203.0.113.15");
    expect(mocks.getPublicReportById).toHaveBeenCalledWith(reportId);
    expect(mocks.persistLead).toHaveBeenCalledWith(lead);
    expect(mocks.sendLeadConfirmationEmail).toHaveBeenCalledWith({ email: lead.email, reportUrl: `https://tokenwise.example.test/reports/${reportId}` });
    expect(JSON.stringify(payload)).not.toContain(lead.email);
    expect(JSON.stringify(payload)).not.toContain("service_role");
  });

  it("rejects absent/invalid email, invalid report ID, oversized requests, and client-calculated values", async () => {
    for (const invalid of [
      { reportId },
      { email: "user@example.test" },
      { ...lead, email: "not-an-email" },
      { ...lead, reportId: "invalid" },
      { ...lead, email: "x".repeat(255) + "@example.test" },
      { ...lead, result: { totals: { savings: 999999 } } },
    ]) {
      expect((await POST(makeRequest(invalid))).status).toBe(400);
    }
    expect((await POST(makeRequest(lead, "9000"))).status).toBe(413);
    expect(mocks.consumeLeadRateLimit).not.toHaveBeenCalled();
    expect(mocks.persistLead).not.toHaveBeenCalled();
  });

  it("rejects nonexistent reports and stops on a rate limit before persistence or email", async () => {
    mocks.getPublicReportById.mockResolvedValueOnce(null);
    expect((await POST(makeRequest(lead))).status).toBe(404);
    expect(mocks.persistLead).not.toHaveBeenCalled();

    mocks.consumeLeadRateLimit.mockRejectedValueOnce(new mocks.LeadStoreError("rate_limited"));
    const limited = await POST(makeRequest(lead));
    expect(limited.status).toBe(429);
    expect(mocks.persistLead).not.toHaveBeenCalled();
    expect(mocks.sendLeadConfirmationEmail).not.toHaveBeenCalled();
  });

  it("fails safely if the trusted IP is unavailable or persistence fails, without sending email", async () => {
    mocks.getClientIp.mockReturnValueOnce(null);
    expect((await POST(makeRequest(lead))).status).toBe(503);
    mocks.persistLead.mockRejectedValueOnce(new Error("service-role=private-secret"));
    const response = await POST(makeRequest(lead));
    const text = await response.text();
    expect(response.status).toBe(503);
    expect(text).not.toContain("private-secret");
    expect(mocks.sendLeadConfirmationEmail).not.toHaveBeenCalled();
  });

  it("does not claim provider acceptance when email delivery is unavailable", async () => {
    mocks.sendLeadConfirmationEmail.mockResolvedValueOnce(false);
    const response = await POST(makeRequest(lead));
    const payload = await response.json();
    expect(response.status).toBe(201);
    expect(payload.emailAccepted).toBe(false);
    expect(payload.message).toContain("could not be accepted");
    expect(JSON.stringify(payload)).not.toContain(lead.email);
  });

  it("keeps Supabase service-role credentials out of the client form and API response", async () => {
    const clientSource = readFileSync("src/components/LeadCaptureForm.tsx", "utf8");
    expect(clientSource).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    const response = await POST(makeRequest(lead));
    const payload = await response.text();
    expect(payload).not.toContain("test-service-role-secret");
    expect(payload).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
  });

  it("does not send another confirmation when duplicate lead persistence is rejected", async () => {
    mocks.persistLead.mockRejectedValueOnce(new Error("duplicate key value violates unique index"));
    const response = await POST(makeRequest(lead));
    expect(response.status).toBe(503);
    expect(mocks.sendLeadConfirmationEmail).not.toHaveBeenCalled();
  });
});
