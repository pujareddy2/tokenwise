import { z } from "zod";
import type { LeadSubmission } from "@/lib/leads";
import { hashClientIp } from "@/server/intake/safety";
import { SupabaseAdminError, supabaseAdminFetch } from "@/server/supabase";

const IP_HASH_SECRET = z.string().min(32);
const LeadRateLimitResult = z.object({ allowed: z.boolean(), reason: z.string().min(1) });

type LeadFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export class LeadStoreError extends Error {
  constructor(
    public readonly reason: "not_configured" | "request_failed" | "rate_limited" | "duplicate",
    public readonly statusCode?: number,
    public readonly errorCode?: string,
  ) {
    super(reason);
    this.name = "LeadStoreError";
  }
}

export async function consumeLeadRateLimit(ip: string, fetchImpl?: LeadFetch) {
  const secret = IP_HASH_SECRET.safeParse(process.env.TOKENWISE_INTAKE_IP_HASH_SECRET);
  if (!secret.success) throw new LeadStoreError("not_configured");
  let response: Response;
  try {
    response = await supabaseAdminFetch("/rest/v1/rpc/tokenwise_consume_lead_rate_limit", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: hashClientIp(ip, secret.data) }),
    }, fetchImpl);
    const payload: unknown = await response.json();
    const row = Array.isArray(payload) ? payload[0] : payload;
    const parsed = LeadRateLimitResult.safeParse(row);
    if (!parsed.success) throw new LeadStoreError("request_failed");
    if (!parsed.data.allowed) {
      if (parsed.data.reason === "rate_limited") throw new LeadStoreError("rate_limited");
      throw new LeadStoreError("request_failed");
    }
  } catch (error) {
    if (error instanceof LeadStoreError) throw error;
    throw new LeadStoreError(
      "request_failed",
      error instanceof SupabaseAdminError ? error.statusCode : undefined,
      error instanceof SupabaseAdminError ? error.errorCode : undefined,
    );
  }
}

export async function persistLead(lead: LeadSubmission, fetchImpl?: LeadFetch) {
  let response: Response;
  try {
    response = await supabaseAdminFetch("/rest/v1/tokenwise_leads", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({
        report_id: lead.reportId,
        email: lead.email,
        ...(lead.companyName ? { company_name: lead.companyName } : {}),
        ...(lead.jobRole ? { job_role: lead.jobRole } : {}),
        ...(lead.monthlySpendBand ? { monthly_spend_band: lead.monthlySpendBand } : {}),
      }),
    }, fetchImpl);
  } catch (error) {
    if (error instanceof SupabaseAdminError && error.statusCode === 409 && error.errorCode === "23505") {
      return { duplicate: true as const };
    }
    if (error instanceof LeadStoreError) throw error;
    throw new LeadStoreError(
      "request_failed",
      error instanceof SupabaseAdminError ? error.statusCode : undefined,
      error instanceof SupabaseAdminError ? error.errorCode : undefined,
    );
  }

  // PostgREST may return 201/204 with no body when return=minimal is used.
  // Persistence is authoritative from the HTTP status; never make success
  // depend on an optional response representation.
  try { await response.arrayBuffer(); } catch { /* the 2xx status remains authoritative */ }
  return { persisted: true as const };
}
