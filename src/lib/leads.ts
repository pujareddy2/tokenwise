import { z } from "zod";

export const MONTHLY_SPEND_BANDS = ["under_1k", "1k_10k", "10k_50k", "over_50k"] as const;

export const LeadSubmissionSchema = z.object({
  reportId: z.string().uuid(),
  email: z.string().trim().email().max(254),
  companyName: z.string().trim().min(1).max(120).optional(),
  jobRole: z.string().trim().min(1).max(100).optional(),
  monthlySpendBand: z.enum(MONTHLY_SPEND_BANDS).optional(),
}).strict();

export type LeadSubmission = z.infer<typeof LeadSubmissionSchema>;

export const LeadSubmissionResponseSchema = z.object({
  success: z.literal(true),
  emailAccepted: z.boolean(),
  message: z.string(),
}).strict();
