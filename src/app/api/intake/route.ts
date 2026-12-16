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
import { calculateActualIntakeCost, getClientIp, IntakeSafetyError, reconcileIntake, reserveIntake } from "@/server/intake/safety";

function failure(status: number, code: "invalid_request" | "safety_unavailable" | "rate_limited" | "daily_cap_reached" | "reservation_failed" | "reconciliation_failed" | "request_limit_exceeded" | "ai_unavailable" | "provider_error" | "model_refusal" | "incomplete_response" | "invalid_response", message: string) {
  return NextResponse.json({ fallback: true, code, message }, { status });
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

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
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
    return failure(503, "reservation_failed", "AI intake is temporarily unavailable.");
  }

  let providerPayload: unknown;
  try {
    providerPayload = await requestOpenAIResponse({ apiKey, model: INTAKE_CONFIG.model, description: parsedRequest.data.description, maxInputTokens: reservation.maxInputTokens, maxOutputTokens: reservation.maxOutputTokens });
  } catch (error) {
    try {
      // No response usage is available; settle at the reserved maximum conservatively.
      await reconcileIntake({ reservationId: reservation.reservationId, actualUsd: reservation.estimatedUsd });
    } catch {
      return failure(503, "reconciliation_failed", "AI intake usage could not be reconciled safely.");
    }
    if (error instanceof IntakeProviderError && error.reason === "input_limit_exceeded") return failure(503, "request_limit_exceeded", "AI intake request exceeded the configured safety limit.");
    if (error instanceof IntakeProviderError && error.reason === "timeout") return failure(504, "incomplete_response", "AI intake timed out. Please review the workload manually.");
    if (error instanceof IntakeProviderError && error.reason === "invalid_json") return failure(502, "provider_error", "The AI intake provider returned invalid JSON.");
    return failure(502, "provider_error", "The AI intake provider could not be reached.");
  }

  const actualUsd = calculateActualIntakeCost(providerPayload);
  if (actualUsd === null) return failure(503, "reconciliation_failed", "AI intake usage was missing or invalid, so the request was not accepted.");
  try {
    await reconcileIntake({ reservationId: reservation.reservationId, actualUsd });
  } catch {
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
  });
  if (!result.success) return failure(502, "invalid_response", "The AI intake response failed final validation.");

  return NextResponse.json(result.data);
}

