// src/types/macro.ts  — MacroProgram schema

export type ActionType =
  | 'click'
  | 'type'
  | 'key'
  | 'focus_app'
  | 'wait_element'
  | 'wait_condition'
  | 'screenshot_verify'
  | 'open_url'
  | 'run_script';

export interface SemanticTarget {
  app_name: string;           // e.g. "Safari", "Gmail"
  role: string;               // AXButton, AXTextField, AXMenuItem, etc.
  label?: string;             // Accessibility label / title
  value?: string;             // Current value (for text fields)
  parent_label?: string;      // Parent element label for disambiguation
  index?: number;             // nth match if multiple found (0-based)
  fallback_ocr?: string;      // Text to OCR-search if accessibility fails
  confidence_threshold: number; // 0.0 - 1.0; below this, pause and ask user
}

export interface MacroStep {
  id: string;                 // UUID
  action: ActionType;
  target?: SemanticTarget;
  value?: string;             // For 'type' and 'key' actions
  wait_ms?: number;           // Post-action wait
  description: string;        // Human-readable: "Click Send button in Gmail"
  on_failure: 'pause' | 'skip' | 'abort' | 'fallback';
  fallback_step_id?: string;  // Jump to this step on failure
}

export interface PermissionManifest {
  apps: string[];             // App bundle IDs or names this macro touches
  actions: ActionType[];      // Which action types are used
  network: boolean;           // Does this macro make network requests?
  file_read: string[];        // Glob patterns for files read
  file_write: string[];       // Glob patterns for files written
}

export interface MacroProgram {
  id: string;                 // UUID
  name: string;
  description: string;
  version: string;            // Semver: "1.0.0"
  created_at: string;         // ISO 8601
  updated_at: string;
  permissions: PermissionManifest;
  steps: MacroStep[];
  variables: Record<string, string>; // User-defined variables like $RECIPIENT
  tags: string[];
  execution_stats: {
    run_count: number;
    avg_duration_ms: number;
    success_rate: number;
    last_run: string | null;
  };
}

export interface RecordedEvent {
  timestamp: number;          // Unix ms
  event_type: 'click' | 'type' | 'key' | 'app_focus';
  app_name: string;
  ax_element?: {              // Accessibility element at time of event
    role: string;
    label: string;
    value: string;
    parent_label: string;
    frame: { x: number; y: number; width: number; height: number };
  };
  keyboard_value?: string;    // For type/key events
  mouse_position?: { x: number; y: number };
}

export interface CompilationResult {
  success: boolean;
  macro?: MacroProgram;
  warnings: string[];         // Non-fatal issues during compilation
  errors: string[];           // Fatal issues
  stats: {
    raw_events: number;
    compiled_steps: number;
    removed_redundant: number;
    enriched_by_vlm: number;
  };
}

export interface ExecutionState {
  macro_id: string;
  status: 'idle' | 'running' | 'paused' | 'complete' | 'failed';
  current_step_index: number;
  total_steps: number;
  log: ExecutionLogEntry[];
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
}

export interface ExecutionLogEntry {
  step_id: string;
  step_description: string;
  status: 'success' | 'failed' | 'skipped' | 'waiting_user';
  duration_ms: number;
  strategy_used: 'accessibility_api' | 'ocr' | 'vlm_screenshot' | 'applescript_fallback' | 'user_input';
  error?: string;
}
