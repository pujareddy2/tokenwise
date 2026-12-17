import { afterEach, describe, expect, it, vi } from "vitest";
import { sendLeadConfirmationEmail } from "@/server/leads/email";

const options = {
  email: "user@example.test",
  reportUrl: "https://tokenwise.example.test/reports/00000000-0000-4000-8000-000000000051",
};

function configureResend() {
  vi.stubEnv("RESEND_API_KEY", "resend-test-secret");
  vi.stubEnv("RESEND_FROM_EMAIL", "reports@verified.example.test");
}

describe("Resend confirmation email", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sends only the confirmation and reports accepted only after a provider message ID", async () => {
    configureResend();
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("https://api.resend.com/emails");
      expect(init?.method).toBe("POST");
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer resend-test-secret");
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.from).toBe("reports@verified.example.test");
      expect(body.to).toEqual([options.email]);
      expect(body.subject).toBe("Your TokenWise report link");
      expect(String(body.html)).toContain(options.reportUrl);
      expect(String(body.text)).toContain(options.reportUrl);
      expect(String(body.html)).toContain("not been subscribed to marketing emails");
      return Response.json({ id: "resend-message-id" }, { status: 200 });
    });
    await expect(sendLeadConfirmationEmail(options, fetchImpl)).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("accepts a Resend display-name sender such as the development onboarding sender", async () => {
    configureResend();
    vi.stubEnv("RESEND_FROM_EMAIL", "TokenWise <onboarding@resend.dev>");
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.from).toBe("TokenWise <onboarding@resend.dev>");
      return Response.json({ id: "resend-message-id" });
    });
    await expect(sendLeadConfirmationEmail(options, fetchImpl)).resolves.toBe(true);
  });

  it("returns false for missing configuration, HTTP errors, malformed success, and network failures", async () => {
    const noCall = vi.fn(async () => Response.json({ id: "unexpected" }));
    await expect(sendLeadConfirmationEmail(options, noCall)).resolves.toBe(false);
    expect(noCall).not.toHaveBeenCalled();

    configureResend();
    await expect(sendLeadConfirmationEmail(options, async () => new Response("private-provider-error", { status: 403 }))).resolves.toBe(false);
    await expect(sendLeadConfirmationEmail(options, async () => Response.json({ error: "private-provider-error" }))).resolves.toBe(false);
    await expect(sendLeadConfirmationEmail(options, async () => { throw new Error("provider-secret"); })).resolves.toBe(false);
  });
});
