import { z } from "zod";

export const LogLevelSchema = z.enum(["debug", "info", "warn", "error"]);
export type LogLevel = z.infer<typeof LogLevelSchema>;

export const LogRotationFrequencySchema = z.enum(["daily", "hourly"]);
export type LogRotationFrequency = z.infer<typeof LogRotationFrequencySchema>;

export const LoggingConfigSchema = z.object({
  level: LogLevelSchema.default("info"),
  retentionDays: z.number().int().min(1).max(365).default(30),
  rotationFrequency: LogRotationFrequencySchema.default("daily"),
  maxFileSizeMb: z.number().int().min(5).max(200).default(20),
  compressRotated: z.boolean().default(true)
});
export type LoggingConfig = z.infer<typeof LoggingConfigSchema>;

export const UpdateLoggingConfigSchema = LoggingConfigSchema.partial();
export type UpdateLoggingConfig = z.infer<typeof UpdateLoggingConfigSchema>;

export const LogFileDtoSchema = z.object({
  filename: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  modifiedAt: z.string(),
  compressed: z.boolean(),
  active: z.boolean()
});
export type LogFileDto = z.infer<typeof LogFileDtoSchema>;

export const LogEntryDtoSchema = z.object({
  time: z.string(),
  level: z.string(),
  component: z.string().optional(),
  msg: z.string(),
  reqId: z.string().optional(),
  sourceSlug: z.string().optional(),
  runId: z.string().optional(),
  eventId: z.string().optional(),
  durationMs: z.number().optional(),
  extra: z.record(z.unknown()).optional()
});
export type LogEntryDto = z.infer<typeof LogEntryDtoSchema>;
