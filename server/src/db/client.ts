import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface DatabaseContext {
  sqlite: DatabaseSync;
  transaction: <T>(fn: () => T) => T;
  close: () => void;
}

const INIT_SQL = `
CREATE TABLE IF NOT EXISTS game_sources (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  game_title TEXT NOT NULL,
  account_label TEXT NOT NULL DEFAULT '',
  adapter_type TEXT NOT NULL,
  adapter_config_json TEXT NOT NULL DEFAULT '{}',
  webhook_token_hash TEXT NOT NULL,
  icon_url TEXT,
  accent_color TEXT NOT NULL DEFAULT '#10B981',
  reset_hour_utc INTEGER NOT NULL DEFAULT 20,
  session_timeout_min INTEGER NOT NULL DEFAULT 90,
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sources_slug ON game_sources (slug);

CREATE TABLE IF NOT EXISTS execution_runs (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES game_sources(id) ON DELETE CASCADE,
  external_run_id TEXT,
  game_day TEXT NOT NULL,
  status TEXT NOT NULL,
  summary TEXT,
  error_message TEXT,
  metrics_json TEXT NOT NULL DEFAULT '{}',
  screenshot_path TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  duration_sec INTEGER,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_source_created ON execution_runs (source_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_runs_source_gameday ON execution_runs (source_id, game_day DESC);
CREATE INDEX IF NOT EXISTS idx_runs_source_status ON execution_runs (source_id, status);

CREATE TABLE IF NOT EXISTS execution_tasks (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES execution_runs(id) ON DELETE CASCADE,
  task_name TEXT NOT NULL,
  task_key TEXT,
  status TEXT NOT NULL,
  detail TEXT,
  error_message TEXT,
  duration_sec INTEGER,
  order_index INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_run_name ON execution_tasks (run_id, task_name);
CREATE INDEX IF NOT EXISTS idx_tasks_run_order ON execution_tasks (run_id, order_index ASC);

CREATE TABLE IF NOT EXISTS raw_webhook_events (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES game_sources(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES execution_runs(id) ON DELETE SET NULL,
  idempotency_key TEXT,
  http_method TEXT NOT NULL,
  headers_json TEXT NOT NULL,
  query_json TEXT NOT NULL,
  raw_body TEXT NOT NULL,
  parse_status TEXT NOT NULL,
  parse_error TEXT,
  received_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_raw_source_received ON raw_webhook_events (source_id, received_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_raw_source_idem
  ON raw_webhook_events (source_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export function initDatabase(dbPath: string): DatabaseContext {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA synchronous = NORMAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec("PRAGMA busy_timeout = 5000;");
  sqlite.exec(INIT_SQL);

  return {
    sqlite,
    transaction: <T>(fn: () => T): T => {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const result = fn();
        sqlite.exec("COMMIT");
        return result;
      } catch (err) {
        try {
          sqlite.exec("ROLLBACK");
        } catch {
          // ignore rollback error
        }
        throw err;
      }
    },
    close: () => {
      sqlite.close();
    }
  };
}
