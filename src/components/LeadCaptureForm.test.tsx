import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { acquireLeadSubmission, LeadCaptureForm } from "@/components/LeadCaptureForm";

describe("LeadCaptureForm", () => {
  it("renders required email, optional fields, and an explicit no-marketing privacy notice", () => {
    const html = renderToStaticMarkup(createElement(LeadCaptureForm, { reportId: "00000000-0000-4000-8000-000000000051" }));
    expect(html).toContain('for="lead-email"');
    expect(html).toContain('type="email"');
    expect(html).toContain('maxLength="254"');
    expect(html).toContain("Company name");
    expect(html).toContain("Job role");
    expect(html).toContain("Approximate monthly LLM spend");
    expect(html).toContain("does not subscribe you to marketing emails");
    expect(html).toContain('aria-labelledby="lead-heading"');
  });

  it("acquires only one in-flight submission and permits retry after the lock is released", () => {
    const lock = { current: false };
    expect(acquireLeadSubmission(lock)).toBe(true);
    expect(acquireLeadSubmission(lock)).toBe(false);
    lock.current = false;
    expect(acquireLeadSubmission(lock)).toBe(true);
  });
});
