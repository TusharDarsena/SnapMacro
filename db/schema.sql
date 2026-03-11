-- db/schema.sql

CREATE TABLE IF NOT EXISTS macros (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  version TEXT NOT NULL DEFAULT '1.0.0',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  macro_json TEXT NOT NULL,  -- Full MacroProgram JSON
  tags TEXT DEFAULT '[]'     -- JSON array of strings
);

CREATE TABLE IF NOT EXISTS execution_log (
  id TEXT PRIMARY KEY,
  macro_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  duration_ms INTEGER,
  status TEXT NOT NULL,      -- 'success' | 'failed' | 'partial'
  log_json TEXT NOT NULL,    -- Array of ExecutionLogEntry
  strategy_breakdown TEXT,   -- JSON: { accessibility_api: N, ocr: N, vlm: N }
  FOREIGN KEY (macro_id) REFERENCES macros(id)
);

CREATE TABLE IF NOT EXISTS corrections (
  id TEXT PRIMARY KEY,
  macro_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  original_target TEXT NOT NULL,   -- JSON SemanticTarget
  corrected_target TEXT NOT NULL,  -- JSON SemanticTarget
  context_screenshot TEXT,         -- Base64 thumbnail
  FOREIGN KEY (macro_id) REFERENCES macros(id)
);

CREATE INDEX IF NOT EXISTS idx_macros_updated ON macros(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_execlog_macro ON execution_log(macro_id);

CREATE TABLE IF NOT EXISTS memory_graph (
  id TEXT PRIMARY KEY,
  from_app TEXT NOT NULL,
  action TEXT NOT NULL,
  to_app TEXT NOT NULL,
  macro_id TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  weight INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_memory_from ON memory_graph(from_app);
