import { NextResponse } from "next/server";
import { INTAKE_CONFIG } from "@/server/intake/config";
import {
  extractOutputText,
  IntakeModelResponseSchema,
  IntakeProviderError,
  IntakeRequestSchema,
  IntakeResponseSchema,
  requestOpenAIResponse,
} from "@/lib/intake";
import { calculateActualIntakeUsage, getClientIp, IntakeSafetyError, reconcileIntake, reserveIntake } from "@/server/intake/safety";
import { createMockIntakeResponse } from "@/server/intake/mock";

function intakeMode() {
  const mockRequested = process.env.TOKENWISE_INTAKE_MOCK_MODE === "true";
  if (mockRequested && process.env.NODE_ENV !== "development") return "disabled" as const;
  return mockRequested ? "mock" as const : "openai" as const;
}

export async function GET() {
  return NextResponse.json({ providerMode: intakeMode() });
}

function failure(status: number, code: "invalid_request" | "safety_unavailable" | "rate_limited" | "daily_cap_reached" | "reservation_failed" | "reconciliation_failed" | "request_limit_exceeded" | "ai_unavailable" | "provider_error" | "model_refusal" | "incomplete_response" | "invalid_response", message: string) {
  return NextResponse.json({ fallback: true, code, message }, { status });
}

function logSafetyFailure(stage: string, error: unknown) {
  const safetyError = error instanceof IntakeSafetyError ? error : undefined;
  const reason = safetyError?.reason ?? "unexpected_error";
  const statusCode = safetyError?.statusCode ?? "none";
  const operation = safetyError?.operation ?? "unknown_operation";
  const errorCode = safetyError?.errorCode ?? "none";
  const contentType = safetyError?.contentType ?? "none";
  const serverHeader = safetyError?.serverHeader ?? "none";
  const safeMessage = safetyError?.safeMessage ?? "none";
  const safeHint = safetyError?.safeHint ?? "none";
  console.error(`[api/intake] ${stage} failed operation=${operation} reason=${reason} status=${statusCode} code=${errorCode} contentType=${contentType} server=${serverHeader} message=${safeMessage} hint=${safeHint}`);
}

function logCostReconciliationFailure(stage: string, reservedUsd: number, actualUsd: number | null, usage: { inputTokens: number; outputTokens: number } | null, error: unknown, settlementUsd: number | null = actualUsd) {
  const safetyError = error instanceof IntakeSafetyError ? error : undefined;
  const operation = safetyError?.operation ?? "rpc:tokenwise_reconcile_intake";
  const statusCode = safetyError?.statusCode ?? "none";
  const errorCode = safetyError?.errorCode ?? "unknown_reconciliation_error";
  const reserved = reservedUsd.toFixed(9);
  const actual = actualUsd === null ? "unknown" : actualUsd.toFixed(9);
  const settlement = settlementUsd === null ? "unknown" : settlementUsd.toFixed(9);
  const inputTokens = usage?.inputTokens ?? "unknown";
  const outputTokens = usage?.outputTokens ?? "unknown";
  console.error(`[api/intake] ${stage} failed operation=${operation} status=${statusCode} code=${errorCode} model=${INTAKE_CONFIG.model} reserved_usd=${reserved} actual_usd=${actual} settlement_usd=${settlement} input_tokens=${inputTokens} output_tokens=${outputTokens}`);
}

function logProviderFailure(error: unknown, apiKey: string) {
  const providerError = error instanceof IntakeProviderError ? error : undefined;
  const diagnostics = providerError?.diagnostics;
  const safeMessage = diagnostics?.safeMessage ?? (providerError?.reason === "timeout"
    ? "Provider request timed out."
    : providerError?.reason === "network"
      ? "Provider network request failed."
      : providerError?.reason === "invalid_json"
        ? "Provider response was not valid JSON."
        : "Provider request failed unexpectedly.");
  const status = diagnostics?.httpStatus ?? "none";
  const code = diagnostics?.providerCode ?? "none";
  const type = diagnostics?.providerType ?? "none";
  const contentType = diagnostics?.contentType ?? "none";
  console.error(`[api/intake] provider_failure operation=responses.create provider=openai reason=${providerError?.reason ?? "unexpected_error"} status=${status} code=${code} type=${type} content_type=${contentType} model=${INTAKE_CONFIG.model} api_key_configured=${Boolean(apiKey.trim())} api_key_expected_prefix=${apiKey.trim().startsWith("sk-")} message=${safeMessage}`);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return failure(400, "invalid_request", "Request body must be valid JSON.");
  }

  const parsedRequest = IntakeRequestSchema.safeParse(body);
  if (!parsedRequest.success) {
    return failure(400, "invalid_request", parsedRequest.error.issues[0]?.message ?? "Invalid intake request.");
  }

  const mode = intakeMode();
  if (mode === "disabled") {
    console.error(`[api/intake] configuration_failure operation=mock_intake provider=none reason=mock_mode_outside_development`);
    return failure(503, "ai_unavailable", "Development mock extraction is disabled outside development. Configure the real OpenAI provider.");
  }
  if (mode === "mock") {
    try {
      const mockResult = createMockIntakeResponse(parsedRequest.data.description);
      return NextResponse.json(mockResult, { headers: { "X-Tokenwise-Intake-Mode": "mock" } });
    } catch (error) {
      if (error instanceof Error && error.message.includes("could not identify workload information")) {
        return failure(422, "invalid_response", "Development mock extraction could not identify workload information. Add a workload type, monthly request volume, or token counts.");
      }
      return failure(502, "invalid_response", "Development mock extraction could not create valid workload data.");
    }
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
  if (!apiKey) {
    console.error(`[api/intake] configuration_failure operation=responses.create provider=openai reason=missing_api_key model=${INTAKE_CONFIG.model} api_key_configured=false`);
    return failure(503, "ai_unavailable", "AI intake is not configured.");
  }

  const clientIp = getClientIp(request);
  if (!clientIp) return failure(503, "safety_unavailable", "AI intake is unavailable until a trusted client address is available.");

  let reservation: Awaited<ReturnType<typeof reserveIntake>>;
  try {
    reservation = await reserveIntake({ ip: clientIp });
  } catch (error) {
    if (error instanceof IntakeSafetyError && error.reason === "rate_limited") return failure(429, "rate_limited", "AI intake rate limit reached. Please try again later.");
    if (error instanceof IntakeSafetyError && error.reason === "daily_cap_reached") return failure(429, "daily_cap_reached", "AI intake daily limit reached. Please try again tomorrow.");
    logSafetyFailure("reservation", error);
    if (error instanceof IntakeSafetyError && error.reason === "publishable_key") return failure(503, "safety_unavailable", "The configured Supabase key is publishable, not server-side. Set SUPABASE_SECRET_KEY to your project's sb_secret_ key (or use the legacy service-role key) in the project-root .env, then restart the development server.");
    if (error instanceof IntakeSafetyError && error.reason === "invalid_base_url") return failure(503, "safety_unavailable", "SUPABASE_URL must be the project's API base URL (for example, https://<project-ref>.supabase.co), not a Supabase Dashboard URL. Update the project-root .env and restart the development server.");
    if (error instanceof IntakeSafetyError && error.reason === "not_configured") return failure(503, "safety_unavailable", "AI intake safety needs SUPABASE_SECRET_KEY (or legacy SUPABASE_SERVICE_ROLE_KEY) and TOKENWISE_INTAKE_IP_HASH_SECRET in the project-root .env.local or .env. Restart the development server after configuring them.");
    if (error instanceof IntakeSafetyError && error.statusCode === 401) return failure(503, "safety_unavailable", "Supabase rejected the server key for AI intake. Check that SUPABASE_SECRET_KEY is a server-only secret key and restart the development server.");
    if (error instanceof IntakeSafetyError && (error.statusCode === 403 || error.errorCode === "42501")) return failure(503, "safety_unavailable", "Supabase denied the intake safety RPC. Confirm its service-role execute grant and server key permissions.");
    if (error instanceof IntakeSafetyError && (error.statusCode === 404 || error.errorCode === "PGRST202")) return failure(503, "safety_unavailable", "Supabase could not find the intake reservation RPC. Confirm the intake safety migration is applied and refresh the Supabase Data API schema cache.");
    if (error instanceof IntakeSafetyError && (error.statusCode === 308 || error.statusCode === 301 || error.statusCode === 302 || error.statusCode === 307)) return failure(503, "safety_unavailable", "Supabase redirected the configured API URL. Set SUPABASE_URL to the project's API base URL, not a Dashboard URL, then restart the development server.");
    if (error instanceof IntakeSafetyError && error.statusCode === 405) return failure(503, "safety_unavailable", "The configured Supabase endpoint returned HTTP 405. Check the sanitized server diagnostic and Supabase API Gateway logs.");
    return failure(503, "reservation_failed", "AI intake is temporarily unavailable.");
  }

  let providerPayload: unknown;
  try {
    providerPayload = await requestOpenAIResponse({ apiKey, model: INTAKE_CONFIG.model, description: parsedRequest.data.description, maxInputTokens: reservation.maxInputTokens, maxOutputTokens: reservation.maxOutputTokens });
  } catch (error) {
    logProviderFailure(error, apiKey);
    try {
      // No response usage is available; settle at the reserved maximum conservatively.
      await reconcileIntake({ reservationId: reservation.reservationId, actualUsd: reservation.estimatedUsd });
    } catch (reconciliationError) {
      logCostReconciliationFailure("provider_failure_reconciliation", reservation.estimatedUsd, null, null, reconciliationError, reservation.estimatedUsd);
      return failure(503, "reconciliation_failed", "AI intake usage could not be reconciled safely.");
    }
    if (error instanceof IntakeProviderError && error.reason === "input_limit_exceeded") return failure(503, "request_limit_exceeded", "AI intake request exceeded the configured safety limit.");
    if (error instanceof IntakeProviderError && error.reason === "timeout") return failure(504, "incomplete_response", "AI intake timed out. Please review the workload manually.");
    if (error instanceof IntakeProviderError && error.reason === "invalid_json") return failure(502, "provider_error", "The AI intake provider returned invalid JSON.");
    if (error instanceof IntakeProviderError && error.reason === "http") {
      const status = error.diagnostics.httpStatus;
      if (status === 401 || status === 403) return failure(502, "provider_error", "The AI provider rejected its server-side credentials or permissions. Check the configured OpenAI project key.");
      if (status === 404) return failure(502, "provider_error", "The configured AI model or API endpoint is unavailable.");
      if (status === 429) return failure(503, "provider_error", "The AI provider is rate-limited or its usage quota is unavailable. Please try again later.");
      if (status !== undefined && status >= 500) return failure(503, "provider_error", "The AI provider is temporarily unavailable. Please try again later.");
      return failure(502, "provider_error", "The AI provider rejected the extraction request. Please review the description or contact the application administrator.");
    }
    if (error instanceof IntakeProviderError && error.reason === "network") return failure(503, "provider_error", "The AI provider could not be reached. Please try again later.");
    return failure(502, "provider_error", "The AI intake provider request failed.");
  }

  const actualUsage = calculateActualIntakeUsage(providerPayload);
  if (actualUsage === null) {
    console.error(`[api/intake] usage validation failed operation=openai_usage_validation reason=missing_or_invalid_usage model=${INTAKE_CONFIG.model} reserved_usd=${reservation.estimatedUsd.toFixed(9)} actual_usd=unknown input_tokens=unknown output_tokens=unknown`);
    return failure(503, "reconciliation_failed", "AI intake usage was missing or invalid, so the request was not accepted.");
  }
  try {
    await reconcileIntake({ reservationId: reservation.reservationId, actualUsd: actualUsage.actualUsd });
  } catch (error) {
    logCostReconciliationFailure("usage_reconciliation", reservation.estimatedUsd, actualUsage.actualUsd, actualUsage, error);
    return failure(503, "reconciliation_failed", "AI intake usage could not be reconciled safely.");
  }

  if (providerPayload && typeof providerPayload === "object" && (providerPayload as { status?: unknown }).status === "incomplete") {
    return failure(502, "incomplete_response", "The AI intake response was incomplete.");
  }
  const extracted = extractOutputText(providerPayload);
  if (extracted.refusal) return failure(422, "model_refusal", "The AI model refused to extract this workload.");
  if (!extracted.text) return failure(502, "invalid_response", "The AI intake response did not contain structured output.");

  let modelOutput: unknown;
  try {
    modelOutput = JSON.parse(extracted.text);
  } catch {
    return failure(502, "invalid_response", "The AI intake response was not valid JSON.");
  }

  const parsedOutput = IntakeModelResponseSchema.safeParse(modelOutput);
  if (!parsedOutput.success) return failure(502, "invalid_response", "The AI intake response failed validation.");

  const result = IntakeResponseSchema.safeParse({
    lines: parsedOutput.data.lines.map((line, index) => ({ id: `intake-${index + 1}`, ...line })),
    warnings: parsedOutput.data.warnings,
    providerMode: "openai",
  });
  if (!result.success) return failure(502, "invalid_response", "The AI intake response failed final validation.");

  return NextResponse.json(result.data);
}

