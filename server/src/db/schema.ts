export interface GameSourceRow {
  id: string;
  slug: string;
  name: string;
  gameTitle: string;
  accountLabel: string;
  adapterType: string;
  adapterConfigJson: string;
  webhookTokenHash: string;
  iconUrl: string | null;
  accentColor: string;
  resetHourUtc: number;
  sessionTimeoutMin: number;
  sortOrder: number;
  enabled: boolean;
  createdAt: string;
}

export interface ExecutionRunRow {
  id: string;
  sourceId: string;
  externalRunId: string | null;
  gameDay: string;
  status: string;
  summary: string | null;
  errorMessage: string | null;
  metricsJson: string;
  screenshotPath: string | null;
  startedAt: string;
  finishedAt: string | null;
  durationSec: number | null;
  createdAt: string;
}

export interface ExecutionTaskRow {
  id: string;
  runId: string;
  taskName: string;
  taskKey: string | null;
  status: string;
  detail: string | null;
  errorMessage: string | null;
  durationSec: number | null;
  orderIndex: number;
  updatedAt: string;
}

export interface RawWebhookEventRow {
  id: string;
  sourceId: string;
  runId: string | null;
  idempotencyKey: string | null;
  httpMethod: string;
  headersJson: string;
  queryJson: string;
  rawBody: string;
  parseStatus: string;
  parseError: string | null;
  receivedAt: string;
}

export interface AppSettingRow {
  key: string;
  valueJson: string;
  updatedAt: string;
}

export function mapRawGameSource(r: Record<string, unknown>): GameSourceRow {
  return {
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    gameTitle: String(r.game_title),
    accountLabel: String(r.account_label ?? ""),
    adapterType: String(r.adapter_type),
    adapterConfigJson: String(r.adapter_config_json ?? "{}"),
    webhookTokenHash: String(r.webhook_token_hash),
    iconUrl: r.icon_url == null ? null : String(r.icon_url),
    accentColor: String(r.accent_color ?? "#10B981"),
    resetHourUtc: Number(r.reset_hour_utc ?? 20),
    sessionTimeoutMin: Number(r.session_timeout_min ?? 90),
    sortOrder: Number(r.sort_order ?? 0),
    enabled: Boolean(r.enabled),
    createdAt: String(r.created_at)
  };
}

export function mapRawExecutionRun(r: Record<string, unknown>): ExecutionRunRow {
  return {
    id: String(r.id),
    sourceId: String(r.source_id),
    externalRunId: r.external_run_id == null ? null : String(r.external_run_id),
    gameDay: String(r.game_day),
    status: String(r.status),
    summary: r.summary == null ? null : String(r.summary),
    errorMessage: r.error_message == null ? null : String(r.error_message),
    metricsJson: String(r.metrics_json ?? "{}"),
    screenshotPath: r.screenshot_path == null ? null : String(r.screenshot_path),
    startedAt: String(r.started_at),
    finishedAt: r.finished_at == null ? null : String(r.finished_at),
    durationSec: r.duration_sec == null ? null : Number(r.duration_sec),
    createdAt: String(r.created_at)
  };
}

export function mapRawExecutionTask(r: Record<string, unknown>): ExecutionTaskRow {
  return {
    id: String(r.id),
    runId: String(r.run_id),
    taskName: String(r.task_name),
    taskKey: r.task_key == null ? null : String(r.task_key),
    status: String(r.status),
    detail: r.detail == null ? null : String(r.detail),
    errorMessage: r.error_message == null ? null : String(r.error_message),
    durationSec: r.duration_sec == null ? null : Number(r.duration_sec),
    orderIndex: Number(r.order_index),
    updatedAt: String(r.updated_at)
  };
}

export function mapRawWebhookEvent(r: Record<string, unknown>): RawWebhookEventRow {
  return {
    id: String(r.id),
    sourceId: String(r.source_id),
    runId: r.run_id == null ? null : String(r.run_id),
    idempotencyKey: r.idempotency_key == null ? null : String(r.idempotency_key),
    httpMethod: String(r.http_method),
    headersJson: String(r.headers_json),
    queryJson: String(r.query_json),
    rawBody: String(r.raw_body),
    parseStatus: String(r.parse_status),
    parseError: r.parse_error == null ? null : String(r.parse_error),
    receivedAt: String(r.received_at)
  };
}

export function mapRawAppSetting(r: Record<string, unknown>): AppSettingRow {
  return {
    key: String(r.key),
    valueJson: String(r.value_json),
    updatedAt: String(r.updated_at)
  };
}
