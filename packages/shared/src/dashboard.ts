import { z } from "zod";
import { RunStatusSchema, TaskStatusSchema } from "./events.js";
import { GameSourceDtoSchema } from "./sources.js";

export const ExecutionTaskDtoSchema = z.object({
  id: z.string(),
  runId: z.string(),
  taskName: z.string(),
  taskKey: z.string().nullable(),
  status: TaskStatusSchema,
  detail: z.string().nullable(),
  errorMessage: z.string().nullable(),
  durationSec: z.number().nullable(),
  orderIndex: z.number().int(),
  updatedAt: z.string()
});
export type ExecutionTaskDto = z.infer<typeof ExecutionTaskDtoSchema>;

export const ExecutionRunDtoSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  externalRunId: z.string().nullable(),
  gameDay: z.string(),
  status: RunStatusSchema,
  summary: z.string().nullable(),
  errorMessage: z.string().nullable(),
  metrics: z.record(z.union([z.string(), z.number()])),
  screenshotUrl: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  durationSec: z.number().nullable(),
  createdAt: z.string(),
  tasks: z.array(ExecutionTaskDtoSchema)
});
export type ExecutionRunDto = z.infer<typeof ExecutionRunDtoSchema>;

export const HistoryDayDtoSchema = z.object({
  gameDay: z.string(),
  status: RunStatusSchema,
  passedTasks: z.number().int(),
  totalTasks: z.number().int(),
  durationSec: z.number().nullable(),
  runId: z.string().nullable()
});
export type HistoryDayDto = z.infer<typeof HistoryDayDtoSchema>;

export const DashboardCardDtoSchema = z.object({
  source: GameSourceDtoSchema,
  currentGameDay: z.string(),
  displayStatus: RunStatusSchema,
  latestRun: ExecutionRunDtoSchema.nullable(),
  history: z.array(HistoryDayDtoSchema)
});
export type DashboardCardDto = z.infer<typeof DashboardCardDtoSchema>;

export const DashboardResponseSchema = z.object({
  generatedAt: z.string(),
  historyDays: z.number().int(),
  kpis: z.object({
    totalSources: z.number().int(),
    passedToday: z.number().int(),
    needsAttention: z.number().int(),
    running: z.number().int(),
    pendingToday: z.number().int(),
    lastSyncAt: z.string().nullable()
  }),
  cards: z.array(DashboardCardDtoSchema)
});
export type DashboardResponse = z.infer<typeof DashboardResponseSchema>;

export const ParseStatusSchema = z.enum(["pending", "parsed", "warning", "failed"]);
export type ParseStatus = z.infer<typeof ParseStatusSchema>;

export const RawEventDtoSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  runId: z.string().nullable(),
  idempotencyKey: z.string().nullable(),
  httpMethod: z.string(),
  headers: z.record(z.unknown()),
  query: z.record(z.unknown()),
  rawBody: z.string(),
  parseStatus: ParseStatusSchema,
  parseError: z.string().nullable(),
  receivedAt: z.string()
});
export type RawEventDto = z.infer<typeof RawEventDtoSchema>;

export function isValidDisplayTimezone(tz: string): boolean {
  if (tz === "auto") return true;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const AppSettingsSchema = z.object({
  locale: z.enum(["en", "zh-CN"]).default("en"),
  timezone: z
    .string()
    .min(1)
    .max(100)
    .refine(isValidDisplayTimezone, { message: "Invalid IANA timezone" })
    .default("auto"),
  historyDays: z.number().int().min(7).max(30).default(7),
  retentionScreenshotDays: z.number().int().min(1).max(365).default(30),
  retentionRawEventDays: z.number().int().min(1).max(365).default(60)
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const SseEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("connected"),
    timestamp: z.string()
  }),
  z.object({
    type: z.literal("heartbeat"),
    timestamp: z.string()
  }),
  z.object({
    type: z.literal("run.updated"),
    sourceId: z.string(),
    runId: z.string(),
    status: RunStatusSchema,
    timestamp: z.string()
  }),
  z.object({
    type: z.literal("source.updated"),
    sourceId: z.string(),
    timestamp: z.string()
  }),
  z.object({
    type: z.literal("source.ping"),
    sourceId: z.string(),
    timestamp: z.string()
  }),
  z.object({
    type: z.literal("theme.updated"),
    timestamp: z.string()
  })
]);
export type SseEvent = z.infer<typeof SseEventSchema>;
