import { z } from "zod";

export const EventKindSchema = z.enum([
  "run_snapshot",
  "run_start",
  "task_update",
  "run_end",
  "ping"
]);
export type EventKind = z.infer<typeof EventKindSchema>;

export const RunStatusSchema = z.enum([
  "running",
  "success",
  "partial",
  "failed",
  "canceled",
  "pending",
  "unknown"
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const TaskStatusSchema = z.enum([
  "success",
  "failed",
  "warning",
  "skipped",
  "running"
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const NormalizedTaskSchema = z.object({
  name: z.string().min(1),
  taskKey: z.string().optional(),
  status: TaskStatusSchema,
  detail: z.string().optional(),
  errorMessage: z.string().optional(),
  durationSec: z.number().nonnegative().optional()
});
export type NormalizedTask = z.infer<typeof NormalizedTaskSchema>;

export const NormalizedEventSchema = z.object({
  kind: EventKindSchema,
  externalEventId: z.string().optional(),
  externalRunId: z.string().optional(),
  occurredAt: z.string().datetime({ offset: true }),
  status: RunStatusSchema.optional(),
  summary: z.string().optional(),
  errorMessage: z.string().optional(),
  durationSec: z.number().nonnegative().optional(),
  tasks: z.array(NormalizedTaskSchema).optional(),
  metrics: z.record(z.union([z.string(), z.number()])).optional(),
  screenshot: z
    .object({
      base64: z.string().optional(),
      url: z.string().optional()
    })
    .optional(),
  warnings: z.array(z.string()).optional()
});
export type NormalizedEvent = z.infer<typeof NormalizedEventSchema>;
