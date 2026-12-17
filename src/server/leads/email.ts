import { z } from "zod";

const ResendConfig = z.object({ apiKey: z.string().min(1), fromEmail: z.string().trim().min(1) });
const ResendAccepted = z.object({ id: z.string().min(1) });
const RESEND_EMAILS_ENDPOINT = "https://api.resend.com/emails";
const EMAIL_TIMEOUT_MS = 8_000;

type EmailFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function senderAddress(value: string) {
  const address = value.match(/<([^<>]+)>/)?.[1] ?? value;
  return z.email().safeParse(address.trim()).success;
}

function safeProviderText(value: unknown) {
  if (typeof value !== "string") return undefined;
  return value.replace(/[\r\n\t]+/g, " ").slice(0, 240);
}

/** Returns true only when Resend confirms acceptance with a successful HTTP response and message ID. */
export async function sendLeadConfirmationEmail(
  options: { email: string; reportUrl: string },
  fetchImpl: EmailFetch = fetch,
) {
  const config = ResendConfig.safeParse({
    apiKey: process.env.RESEND_API_KEY,
    fromEmail: process.env.RESEND_FROM_EMAIL,
  });
  if (!config.success || !senderAddress(config.data.fromEmail)) {
    console.error("[api/leads] email delivery failed", { operation: "resend.send", reason: "invalid_configuration" });
    return false;
  }

  const safeUrl = escapeHtml(options.reportUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);
  try {
    const response = await fetchImpl(RESEND_EMAILS_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.data.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.data.fromEmail,
        to: [options.email],
        subject: "Your TokenWise report link",
        html: `<p>Your TokenWise cost optimization report is ready.</p><p><a href="${safeUrl}">View your report</a></p><p>This is a one-time confirmation. You have not been subscribed to marketing emails.</p>`,
        text: `Your TokenWise cost optimization report is ready: ${options.reportUrl}\n\nThis is a one-time confirmation. You have not been subscribed to marketing emails.`,
      }),
      signal: controller.signal,
    });
    const bodyText = await response.text();
    let body: unknown;
    try { body = JSON.parse(bodyText); } catch { body = undefined; }
    if (!response.ok) {
      const error = body && typeof body === "object" && "error" in body ? body.error : undefined;
      const details = error && typeof error === "object" ? error as Record<string, unknown> : {};
      console.error("[api/leads] email delivery failed", {
        operation: "resend.send",
        reason: "provider_rejected",
        status: response.status,
        name: safeProviderText(details.name),
        message: safeProviderText(details.message),
      });
      return false;
    }
    return ResendAccepted.safeParse(body).success;
  } catch {
    console.error("[api/leads] email delivery failed", {
      operation: "resend.send",
      reason: controller.signal.aborted ? "timeout" : "network_error",
    });
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
