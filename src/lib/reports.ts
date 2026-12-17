import { z } from "zod";
import { CostEngineResultSchema } from "@/lib/cost-engine/result-schema";
import { WorkloadLineSchema } from "@/lib/workload";

export const CreateReportRequestSchema = z.object({
  workloads: z.array(WorkloadLineSchema.strict()).min(1, "At least one workload is required"),
}).strict();

export const CreateReportResponseSchema = z.object({
  reportId: z.string().uuid(),
  createdAt: z.string().datetime({ offset: true }),
  result: CostEngineResultSchema,
});

export const CreateReportErrorSchema = z.object({
  code: z.enum(["invalid_request", "request_too_large", "report_unavailable"]),
  message: z.string(),
});

export type CreateReportRequest = z.infer<typeof CreateReportRequestSchema>;
export type CreateReportResponse = z.infer<typeof CreateReportResponseSchema>;
