import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { INTAKE_CONFIG } from "@/server/intake/config";

const DAILY_SPEND_LIMIT_USD = 5;
const RESERVE_RPC = "tokenwise_reserve_intake";
const RECONCILE_RPC = "tokenwise_reconcile_intake";

const SafetyConfigSchema = z.object({
  supabaseUrl: z.string().url(),
  serviceRoleKey: z.string().min(1),
  ipHashSecret: z.string().min(32),
});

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
  constructor(public readonly reason: "not_configured" | "rpc_failed" | "rate_limited" | "daily_cap_reached" | "reconciliation_failed") {
    super(reason);
    this.name = "IntakeSafetyError";
  }
}

type SafetyFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function readConfig() {
  const parsed = SafetyConfigSchema.safeParse({
    supabaseUrl: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ipHashSecret: process.env.TOKENWISE_INTAKE_IP_HASH_SECRET,
  });
  if (!parsed.success) throw new IntakeSafetyError("not_configured");
  return parsed.data;
}

export function hashClientIp(ip: string, secret: string) {
  return createHmac("sha256", secret).update(ip).digest("hex");
}

export function getClientIp(request: Request) {
  const trustedProxyIp = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (!trustedProxyIp || trustedProxyIp.includes(",") || isIP(trustedProxyIp) === 0) return null;
  return trustedProxyIp;
}

function maximumReservationUsd() {
  return (INTAKE_CONFIG.maxInputTokens * INTAKE_CONFIG.pricing.inputUsdPer1kTokens + INTAKE_CONFIG.maxOutputTokens * INTAKE_CONFIG.pricing.outputUsdPer1kTokens) / 1_000;
}

async function callRpc<T>(rpcName: string, body: Record<string, unknown>, schema: z.ZodType<T>, fetchImpl: SafetyFetch) {
  const config = readConfig();
  let response: Response;
  try {
    response = await fetchImpl(`${config.supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/${rpcName}`, {
      method: "POST",
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new IntakeSafetyError("rpc_failed");
  }
  if (!response.ok) throw new IntakeSafetyError("rpc_failed");
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new IntakeSafetyError("rpc_failed");
  }
  const row = Array.isArray(payload) ? payload[0] : payload;
  const parsed = schema.safeParse(row);
  if (!parsed.success) throw new IntakeSafetyError("rpc_failed");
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
  if (!result.allowed || !result.reservation_id || result.estimated_usd === null || Math.abs(result.estimated_usd - estimatedUsd) > 0.000000001) throw new IntakeSafetyError("rpc_failed");
  return { reservationId: result.reservation_id, estimatedUsd, maxInputTokens: INTAKE_CONFIG.maxInputTokens, maxOutputTokens: INTAKE_CONFIG.maxOutputTokens, ipHash };
}

export function calculateActualIntakeCost(payload: unknown) {
  readConfig();
  if (!payload || typeof payload !== "object") return null;
  const usage = (payload as { usage?: unknown }).usage;
  if (!usage || typeof usage !== "object") return null;
  const inputTokens = (usage as { input_tokens?: unknown }).input_tokens;
  const outputTokens = (usage as { output_tokens?: unknown }).output_tokens;
  if (typeof inputTokens !== "number" || !Number.isSafeInteger(inputTokens) || inputTokens < 0 || typeof outputTokens !== "number" || !Number.isSafeInteger(outputTokens) || outputTokens < 0) return null;
  return (inputTokens * INTAKE_CONFIG.pricing.inputUsdPer1kTokens + outputTokens * INTAKE_CONFIG.pricing.outputUsdPer1kTokens) / 1_000;
}

export async function reconcileIntake(options: { reservationId: string; actualUsd: number; fetchImpl?: SafetyFetch }) {
  if (!Number.isFinite(options.actualUsd) || options.actualUsd < 0 || options.actualUsd > DAILY_SPEND_LIMIT_USD) throw new IntakeSafetyError("reconciliation_failed");
  const result = await callRpc(RECONCILE_RPC, { p_reservation_id: options.reservationId, p_actual_usd: options.actualUsd }, ReconcileResultSchema, options.fetchImpl ?? fetch);
  if (!result.reconciled) throw new IntakeSafetyError("reconciliation_failed");
}
