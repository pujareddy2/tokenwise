import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { INTAKE_CONFIG } from "@/server/intake/config";
import { ensureSupabaseAdminConfigured, SupabaseAdminError, supabaseAdminFetch } from "@/server/supabase";

const DAILY_SPEND_LIMIT_USD = 5;
const RESERVATION_USD_SCALE = 1_000_000;
const RESERVE_RPC = "tokenwise_reserve_intake";
const RECONCILE_RPC = "tokenwise_reconcile_intake";

const SafetyConfigSchema = z.object({ ipHashSecret: z.string().min(32) });

const RpcResultSchema = z.object({
  allowed: z.boolean(),
  reason: z.string().min(1),
  reservation_id: z.string().uuid().nullable(),
  estimated_usd: z.coerce.number().finite().nonnegative().nullable(),
});

const ReconcileResultSchema = z.object({
  reconciled: z.boolean(),
  reason: z.string().min(1),
});

export class IntakeSafetyError extends Error {
  constructor(
    public readonly reason: "not_configured" | "invalid_base_url" | "publishable_key" | "rpc_failed" | "rate_limited" | "daily_cap_reached" | "reconciliation_failed",
    public readonly statusCode?: number,
    public readonly errorCode?: string,
    public readonly operation?: string,
    public readonly contentType?: string,
    public readonly safeMessage?: string,
    public readonly safeHint?: string,
    public readonly serverHeader?: string,
  ) {
    super(reason);
    this.name = "IntakeSafetyError";
  }
}

type SafetyFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function safeErrorCode(value: unknown) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined;
}

function readConfig() {
  const parsed = SafetyConfigSchema.safeParse({
    ipHashSecret: process.env.TOKENWISE_INTAKE_IP_HASH_SECRET,
  });
  if (!parsed.success) throw new IntakeSafetyError("not_configured");
  try {
    ensureSupabaseAdminConfigured();
  } catch (error) {
    if (error instanceof SupabaseAdminError && (error.reason === "publishable_key" || error.reason === "invalid_base_url")) {
      throw new IntakeSafetyError(error.reason, error.statusCode, error.errorCode, error.operation);
    }
    throw new IntakeSafetyError("not_configured");
  }
  return parsed.data;
}

export function hashClientIp(ip: string, secret: string) {
  return createHmac("sha256", secret).update(ip).digest("hex");
}

export function getClientIp(request: Request) {
  const trustedProxyIp = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (trustedProxyIp) {
    return !trustedProxyIp.includes(",") && isIP(trustedProxyIp) !== 0 ? trustedProxyIp : null;
  }

  // Local Next.js development has no Vercel proxy header. Use one shared
  // loopback bucket there so the same durable rate and spend checks still run.
  if (process.env.NODE_ENV !== "development") return null;
  try {
    const hostname = new URL(request.url).hostname.replace(/^\[|\]$/g, "");
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") return "127.0.0.1";
  } catch {
    // Invalid request URLs do not receive a local-development fallback.
  }
  return null;
}

function maximumReservationUsd() {
  const rawUsd = (INTAKE_CONFIG.maxInputTokens * INTAKE_CONFIG.pricing.inputUsdPer1kTokens + INTAKE_CONFIG.maxOutputTokens * INTAKE_CONFIG.pricing.outputUsdPer1kTokens) / 1_000;
  // estimated_usd is NUMERIC(12, 6) in PostgreSQL. Round the reservation up
  // before sending it so the database cannot round the stored maximum down.
  return Math.ceil(rawUsd * RESERVATION_USD_SCALE) / RESERVATION_USD_SCALE;
}

async function callRpc<T>(rpcName: string, body: Record<string, unknown>, schema: z.ZodType<T>, fetchImpl: SafetyFetch) {
  readConfig();
  let response: Response;
  try {
    response = await supabaseAdminFetch(`/rest/v1/rpc/${rpcName}`, {
      method: "POST",
      body: JSON.stringify(body),
    }, fetchImpl);
  } catch (error) {
    if (error instanceof SupabaseAdminError) {
      throw new IntakeSafetyError(
        "rpc_failed",
        error.statusCode,
        error.errorCode,
        error.operation ?? `rpc:${rpcName}`,
        error.contentType,
        error.safeMessage,
        error.safeHint,
        error.serverHeader,
      );
    }
    throw new IntakeSafetyError("rpc_failed", undefined, "transport_error", `rpc:${rpcName}`);
  }
  if (!response.ok) throw new IntakeSafetyError("rpc_failed", response.status, "http_response_not_ok", `rpc:${rpcName}`);
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new IntakeSafetyError("rpc_failed", response.status, "invalid_json_response", `rpc:${rpcName}`);
  }
  const row = Array.isArray(payload) ? payload[0] : payload;
  const parsed = schema.safeParse(row);
  if (!parsed.success) throw new IntakeSafetyError("rpc_failed", response.status, "invalid_rpc_response", `rpc:${rpcName}`);
  return parsed.data;
}

export function estimateMaximumIntakeCost() {
  readConfig();
  return maximumReservationUsd();
}

export async function reserveIntake(options: { ip: string; fetchImpl?: SafetyFetch }) {
  const config = readConfig();
  const estimatedUsd = maximumReservationUsd();
  const ipHash = hashClientIp(options.ip, config.ipHashSecret);
  const result = await callRpc(RESERVE_RPC, { p_ip_hash: ipHash, p_reservation_usd: estimatedUsd }, RpcResultSchema, options.fetchImpl ?? fetch);
  if (!result.allowed && result.reason === "rate_limited") throw new IntakeSafetyError("rate_limited");
  if (!result.allowed && result.reason === "daily_cap_reached") throw new IntakeSafetyError("daily_cap_reached");
  if (!result.allowed) throw new IntakeSafetyError("rpc_failed", 200, safeErrorCode(result.reason) ?? "reservation_denied", `rpc:${RESERVE_RPC}`);
  if (!result.reservation_id || result.estimated_usd === null) throw new IntakeSafetyError("rpc_failed", 200, "invalid_reservation_response", `rpc:${RESERVE_RPC}`);
  if (Math.abs(result.estimated_usd - estimatedUsd) > 0.000000001) throw new IntakeSafetyError("rpc_failed", 200, "reservation_amount_mismatch", `rpc:${RESERVE_RPC}`);
  return { reservationId: result.reservation_id, estimatedUsd, maxInputTokens: INTAKE_CONFIG.maxInputTokens, maxOutputTokens: INTAKE_CONFIG.maxOutputTokens, ipHash };
}

export function calculateActualIntakeUsage(payload: unknown) {
  readConfig();
  if (!payload || typeof payload !== "object") return null;
  const usage = (payload as { usage?: unknown }).usage;
  if (!usage || typeof usage !== "object") return null;
  const inputTokens = (usage as { input_tokens?: unknown }).input_tokens;
  const outputTokens = (usage as { output_tokens?: unknown }).output_tokens;
  if (typeof inputTokens !== "number" || !Number.isSafeInteger(inputTokens) || inputTokens < 0 || typeof outputTokens !== "number" || !Number.isSafeInteger(outputTokens) || outputTokens < 0) return null;
  const actualUsd = (inputTokens * INTAKE_CONFIG.pricing.inputUsdPer1kTokens + outputTokens * INTAKE_CONFIG.pricing.outputUsdPer1kTokens) / 1_000;
  return { inputTokens, outputTokens, actualUsd };
}

export function calculateActualIntakeCost(payload: unknown) {
  return calculateActualIntakeUsage(payload)?.actualUsd ?? null;
}

export async function reconcileIntake(options: { reservationId: string; actualUsd: number; fetchImpl?: SafetyFetch }) {
  const operation = `rpc:${RECONCILE_RPC}`;
  if (!Number.isFinite(options.actualUsd) || options.actualUsd < 0 || options.actualUsd > DAILY_SPEND_LIMIT_USD) {
    throw new IntakeSafetyError("reconciliation_failed", undefined, "invalid_actual_cost", operation);
  }

  let result: z.infer<typeof ReconcileResultSchema>;
  try {
    result = await callRpc(RECONCILE_RPC, { p_reservation_id: options.reservationId, p_actual_usd: options.actualUsd }, ReconcileResultSchema, options.fetchImpl ?? fetch);
  } catch (error) {
    if (error instanceof IntakeSafetyError) {
      throw new IntakeSafetyError("reconciliation_failed", error.statusCode, error.errorCode, error.operation ?? operation, error.contentType, error.safeMessage, error.safeHint, error.serverHeader);
    }
    throw new IntakeSafetyError("reconciliation_failed", undefined, "unexpected_reconciliation_error", operation);
  }

  if (!result.reconciled) {
    const knownReasons = new Set([
      "invalid_actual_cost",
      "reservation_not_found",
      "reservation_already_reconciled",
      "daily_spend_not_found",
      "reservation_ledger_mismatch",
      "actual_cost_exceeds_reservation",
    ]);
    const errorCode = knownReasons.has(result.reason) ? result.reason : "reconciliation_rejected";
    throw new IntakeSafetyError("reconciliation_failed", 200, errorCode, operation);
  }
}
