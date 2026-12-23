import { z } from "zod";
import { RunStatusSchema, TaskStatusSchema } from "./events.js";

export const AdapterTypeSchema = z.enum([
  "onedragon",
  "bettergi",
  "maaend",
  "generic",
  "custom"
]);
export type AdapterType = z.infer<typeof AdapterTypeSchema>;

export const CustomRegexRuleSchema = z.object({
  pattern: z.string().min(1).max(500),
  flags: z.string().max(10).default("gim"),
  target: z.enum(["tasks", "error", "metric", "summary"]),
  metricKey: z.string().max(64).optional(),
  defaultTaskStatus: TaskStatusSchema.default("success")
});
export type CustomRegexRule = z.infer<typeof CustomRegexRuleSchema>;

export const CustomAdapterConfigSchema = z.object({
  mode: z.enum(["jsonpath", "regex", "hybrid"]).default("jsonpath"),
  fields: z
    .object({
      eventKind: z.string().optional(),
      externalEventId: z.string().optional(),
      externalRunId: z.string().optional(),
      status: z.string().optional(),
      title: z.string().optional(),
      summary: z.string().optional(),
      errorMessage: z.string().optional(),
      timestamp: z.string().optional(),
      durationSec: z.string().optional(),
      screenshot: z.string().optional(),
      tasksArray: z.string().optional(),
      taskName: z.string().optional(),
      taskStatus: z.string().optional(),
      taskDetail: z.string().optional(),
      taskError: z.string().optional(),
      textBody: z.string().optional()
    })
    .default({}),
  regexRules: z.array(CustomRegexRuleSchema).default([]),
  statusMap: z
    .record(z.union([RunStatusSchema, TaskStatusSchema]))
    .default({})
});
export type CustomAdapterConfig = z.infer<typeof CustomAdapterConfigSchema>;

export const SlugSchema = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-_]*$/, "Slug must be lowercase alphanumeric with hyphens/underscores");

export const CreateSourceSchema = z.object({
  slug: SlugSchema,
  name: z.string().min(1).max(100),
  gameTitle: z.string().min(1).max(100),
  accountLabel: z.string().max(64).default(""),
  adapterType: AdapterTypeSchema,
  adapterConfig: CustomAdapterConfigSchema.optional(),
  iconUrl: z.string().max(500).nullable().optional(),
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#10B981"),
  resetHourUtc: z.number().int().min(0).max(23).default(20),
  sessionTimeoutMin: z.number().int().min(5).max(720).default(90),
  sortOrder: z.number().int().min(0).max(10000).default(0),
  enabled: z.boolean().default(true)
});
export type CreateSourceInput = z.infer<typeof CreateSourceSchema>;

export const UpdateSourceSchema = CreateSourceSchema.partial().omit({ slug: true });
export type UpdateSourceInput = z.infer<typeof UpdateSourceSchema>;

export const GameSourceDtoSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  gameTitle: z.string(),
  accountLabel: z.string(),
  adapterType: AdapterTypeSchema,
  adapterConfig: CustomAdapterConfigSchema.nullable(),
  iconUrl: z.string().nullable(),
  accentColor: z.string(),
  resetHourUtc: z.number().int(),
  sessionTimeoutMin: z.number().int(),
  sortOrder: z.number().int(),
  enabled: z.boolean(),
  webhookUrl: z.string(),
  createdAt: z.string()
});
export type GameSourceDto = z.infer<typeof GameSourceDtoSchema>;

export const CreateSourceResponseSchema = z.object({
  source: GameSourceDtoSchema,
  webhookToken: z.string(),
  webhookUrlWithToken: z.string()
});
export type CreateSourceResponse = z.infer<typeof CreateSourceResponseSchema>;
