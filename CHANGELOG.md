# Changelog

All notable changes to SnapMacro are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [0.7.0] — 2026-03-11 IST

### Fixed (Step 0 — Bug Fixes)
- `src/App.tsx` — moved engine event listener registration from misused `useState` initializer into a proper `useEffect(() => {}, [])` so the status badge no longer stays stuck on "Connecting…"; added `useEffect` to React import
- `engine/recorder.py` — `start()` no longer throws `RuntimeError("Already recording")`; instead calls `self.stop()` first for a graceful soft restart when React remounts mid-session
- `electron/ipc/storage.ts` — fixed `db/schema.sql` path: at runtime `__dirname` is `dist/electron/ipc/` so path is now `../../../db/schema.sql` (3 levels up); also added `tags_json` to `macro:list` query via `json_extract`
- `engine/requirements.txt` — removed `pyobjc-core`, `pyobjc-framework-ApplicationServices`, `pyobjc-framework-Quartz`, `AppKit`, and bare `pyatspi>=2.46.0` as pip entries; all are platform-specific and not pip-installable on Linux; replaced with comments-only installation instructions
- `demo/run_demo.sh` — replaced unconditional macOS pip install with `$OSTYPE`-aware block: macOS branch installs pyobjc stack; Linux branch installs core pip deps and prints apt reminder
- `src/pages/Recorder.tsx` — added a second `useEffect` whose cleanup calls `stopRecording()` when `isRecording` is true on unmount; prevents engine from staying in recording state when navigating away mid-session
- `tsconfig.electron.json` — created standalone TypeScript config for Electron main process (`module: CommonJS`, `moduleResolution: node`, `esModuleInterop: true`, `rootDir: electron`, `outDir: dist/electron`); does NOT extend root tsconfig to avoid Vite-targeted ESNext/bundler settings
- `package.json` — updated `dev` script to `concurrently "vite" "npm run build:electron && electron dist/electron/main.js"`; added `build:electron` script using `tsc --project tsconfig.electron.json`
- `electron/bridge.ts` — engine now prefers venv Python; checks `~/.snapmacro-venv/bin/python3` then `engine/.venv/bin/python3` in order; falls back to system `python3` if neither exists; Windows still uses `python`
- `demo/seed.js` — database now written to `~/.config/snapmacro/snapmacro.db` (matching `app.getPath('userData')` on Linux); path overridable via `SNAPMACRO_DB_DIR` env var

### Added (Tier 1 — Core Loop)
- `electron/ipc/executor.ts` — subscribes to `bridge.on('engine-event')`; on `EXECUTION_PROGRESS` with terminal status (`complete`/`failed`/`aborted`): inserts row into `execution_log`, updates `execution_stats` in `macro_json`, and writes memory graph edges for consecutive successful step pairs; added `execution:resume` IPC handler for RLHF corrections
- `engine/executor.py` — added `_resolve_variables(macro)`: deep-copies macro and substitutes `$KEY` patterns from `macro.variables` into step `value` fields; called as first line of `execute()`; added `_resume_event` and `_correction` fields for RLHF pause/resume; replaced `_try_ocr_click` stub with real pytesseract + xdotool implementation; added RLHF pause logic in `_execute_step` when all click strategies fail and `on_failure == "pause"`
- `engine/main.py` — added `RESUME_EXECUTION` command handler: sets `executor._correction` and fires `executor._resume_event`
- `src/pages/Editor.tsx` — `StepDetails` now has editable fields for `description`, `on_failure`, `wait_ms`, and `target.confidence_threshold`; changes debounce 500ms then call `saveMacro()`; graph rebuilds on update; added `VariableEditor` panel below flow canvas showing `macro.variables` key→value pairs with inline `<input>` editable fields and "+ Add Variable" button; added RLHF pause modal overlay with screenshot, step info, "Skip Step" and "Retry Original" buttons; added "Step Through" button for one-step-at-a-time execution with "Next Step →" button; added "Export" button calling `exportMacro`

### Added (Tier 2 — Research Contributions)
- `db/schema.sql` — added `memory_graph` table (`id`, `from_app`, `action`, `to_app`, `macro_id`, `timestamp`, `weight`) and `idx_memory_from` index
- `electron/ipc/storage.ts` — added `memory:graph` IPC handler returning nodes (aggregated app totals) and edges from `memory_graph` table
- `electron/ipc/executor.ts` — memory graph edges written after `complete` executions for each consecutive successful step pair; upserts weight on re-execution of same path
- `electron/main.ts` — forwards `EXECUTION_PAUSED` engine event as `execution-paused` IPC channel to renderer; added `macro:export` and `macro:import` IPC handlers using Electron `dialog` API; added `fs` and `dialog` imports
- `electron/preload.ts` — added `resumeExecution`, `exportMacro`, `importMacro`, `getMemoryGraph`, `onExecutionPaused` to contextBridge
- `src/types/electron.d.ts` — added `MemoryGraphNode`, `MemoryGraphEdge` interfaces; added `resumeExecution`, `exportMacro`, `importMacro`, `getMemoryGraph`, `onExecutionPaused` to `ElectronAPI`; added `tags: string[]` to `MacroListItem`
- `src/pages/Memory.tsx` — new page: fetches `getMemoryGraph()` on mount; renders ReactFlow force-directed graph with app-name circle nodes and directed labeled edges; stroke width proportional to weight (1–5px); stats bar showing app and transition counts; empty state with Brain icon
- `src/App.tsx` — added Memory page: imported `Memory` component and `Brain` icon; added `'memory'` to `Page` type; added Memory nav item; added `{page === 'memory' && <Memory />}` renderer

### Added (Tier 3 — Polish)
- `src/pages/Dashboard.tsx` — added search input filtering macros client-side by name/description/tags; added tag chip filter (click tag chip on a macro card to filter by that tag); added "(N of M)" count and "Clear filters" button; added "Import" button calling `importMacro()` then invalidating macros query; `MacroCard` now renders `macro.tags` as clickable chips
- `src/components/MacroNode.tsx` — added `step_through` to `executionStatus` type and `STATUS_COLORS` map (blue pulsing ring `#3b82f6`)

---

## [0.6.0] — 2026-03-11 IST

### Context for next contributor
- **Dev environment is Linux (Ubuntu/Debian).** All changes from this session were
  made and tested on Linux. macOS-specific code paths exist but are untested since 0.5.0.
- **Python venv:** `engine/.venv` must be created with `--system-site-packages` so
  that `pyatspi` (installed via `sudo apt install python3-pyatspi`) is visible inside
  the venv. The venv is gitignored. Setup:
  ```
  cd engine
  python3 -m venv --system-site-packages .venv
  source .venv/bin/activate
  pip install -r requirements.txt
  ```
- **Electron build step is now required before launching.** `npm run dev` compiles
  `electron/**/*.ts` → `dist/electron/` via `npm run build:electron` before starting
  Electron. Changes to electron files require re-running `npm run dev` (no hot reload
  for the main process yet).
- **Root `tsconfig.json` must not be used for Electron.** It uses
  `"module": "ESNext"` + `"moduleResolution": "bundler"` for Vite/React. Electron
  needs CommonJS. `tsconfig.electron.json` is fully standalone (no `extends`) to
  avoid the ESNext override silently winning.

### Added
- `tsconfig.electron.json` — standalone TypeScript config for the Electron main
  process: `module: CommonJS`, `moduleResolution: node`, `esModuleInterop: true`,
  `rootDir: electron`, `outDir: dist/electron`; deliberately does NOT extend root
  tsconfig to avoid the Vite-targeted `ESNext`/`bundler` settings bleeding in

### Changed
- `engine/requirements.txt` — removed `pyobjc-core`, `pyobjc-framework-ApplicationServices`,
  `pyobjc-framework-Quartz`, and `AppKit` as pip entries; all are macOS-only and not
  pip-installable on Linux; replaced with comment-only instructions for manual macOS
  install; `pyatspi` also removed (not on PyPI — install via
  `sudo apt install python3-pyatspi xdotool wmctrl`)
- `demo/run_demo.sh` — replaced single-platform pip install with a platform-aware
  block: macOS installs pyobjc stack; Linux installs `pynput pyatspi` via pip and
  prints apt reminder on failure; shared deps (`python-dotenv`, `Pillow`,
  `anthropic`) installed on both paths
- `src/App.tsx` — replaced misused `useState(() => {...})` listener registration
  with a proper `useEffect(() => {...}, [])`; added `useEffect` to import
- `package.json` — `dev` script now runs `npm run build:electron && electron dist/electron/main.js`
  via concurrently alongside vite; added `build:electron` script
  (`tsc --project tsconfig.electron.json`)
- `electron/ipc/storage.ts` — fixed `db/schema.sql` path: `__dirname` at runtime is
  `dist/electron/ipc/` so path is now `../../../db/schema.sql` (3 levels up to
  project root); previously used `app.getAppPath()` which incorrectly resolves to
  `dist/electron/` (the `"main"` entry dir), not the project root
- `engine/recorder.py` — `start()` no longer throws `RuntimeError("Already recording")`;
  instead stops the current session and restarts cleanly; prevents hard errors when
  the React component remounts mid-recording (e.g. navigating away and back)
- `src/pages/Recorder.tsx` — `useEffect` cleanup now calls `stopRecording()` on
  unmount to keep engine recording state in sync when navigating away

---

## [0.5.0] — 2026-03-08 13:33 IST

### Added
- `engine/accessibility/linux.py` — full AT-SPI accessibility implementation for Linux:
  `get_element_at_position`, `click_element_by_target`, `type_text` (via xdotool),
  `get_frontmost_element`, plus internal BFS (`_bfs_find`) and coordinate search (`_find_at_coords`)
- `engine/recorder.py` — `_watch_linux()` method: pynput listeners with AT-SPI element
  lookup on click and `xdotool getactivewindow` for app-name resolution

### Changed
- `engine/accessibility/__init__.py` — now auto-selects the correct platform module
  (Darwin / Windows / Linux) at import time; raises `RuntimeError` for unsupported platforms
- `engine/executor.py` — replaced all hardcoded `from accessibility.macos import` with
  `from accessibility import`; added Linux support for `open_url` (`xdg-open`),
  `key` (`xdotool key`), and `focus_app` (`wmctrl -a`); AppleScript fallback now
  only attempted on Darwin
- `engine/requirements.txt` — added `pyatspi>=2.46.0` under a new Linux section
- `.env` — added `NO_AT_BRIDGE=0` and `GTK_MODULES=gail:atk-bridge` for AT-SPI bus
- `CHANGELOG.md` — created (this file)
- `README.md` — replaced inline git history section with link to CHANGELOG.md

---

## [0.4.0] — 2026-03-08 12:58 IST

### Added
- `engine/vlm.py` — multi-provider VLM support: mock, Anthropic (Claude claude-sonnet-4-6),
  OpenAI (GPT-4o), Gemini (1.5 Flash), and Ollama (LLaVA local); active provider
  controlled entirely by `VLM_PROVIDER` env var, no code changes needed to switch
- `.env` / `.env.example` — updated with `VLM_PROVIDER`, `OPENAI_API_KEY`,
  `GEMINI_API_KEY` fields
- `README.md` — comprehensive docs: architecture diagram, IPC protocol, MacroProgram
  schema, full install guide, VLM provider table, execution fallback chain, DB schema,
  design system, midterm scope notes

---

## [0.3.0] — 2026-03-08 00:54 IST

### Added
- `src/pages/Benchmark.tsx` — side-by-side benchmark table with speedup badge and
  Recharts `BarChart`; live runner triggers real macro execution for timing
- `demo/benchmark.py` — standalone benchmark script comparing SnapMacro vs baseline
- `demo/gmail_demo_macro.json` — pre-built Gmail demo macro for demonstration
- `demo/seed.js` — seeds the SQLite database with sample macros and execution logs
- `demo/run_demo.sh` — end-to-end demo runner script

---

## [0.2.0] — 2026-03-08 00:54 IST

### Added
- `engine/executor.py` — three-tier execution fallback chain:
  1. AX Accessibility API
  2. AppleScript fallback (`osascript`)
  3. OCR stub (returns `False` — placeholder for future implementation)
  Threading with abort flag; per-step `EXECUTION_STEP_COMPLETE` and
  `EXECUTION_PROGRESS` events emitted over IPC
- `src/pages/Editor.tsx` — ReactFlow flowchart visualisation of macro steps;
  live execution with step highlighting; inline step name editing; step inspector panel
- `src/components/MacroNode.tsx` — custom React Flow node with action-type colour coding
- `src/components/ExecutionLog.tsx` — per-step execution log with status icons and
  duration display
- `src/components/PermissionBadge.tsx` — permission manifest display component

---

## [0.1.0] — 2026-03-08 00:54 IST

### Added
- `src/pages/Dashboard.tsx` — macro list with stats cards, delete, and open-in-editor
- `src/pages/Recorder.tsx` — start/stop recording, live event log, compile, save
- `engine/main.py` — stdin command dispatcher with newline-delimited JSON IPC;
  `emit()` injected into builtins; `python-dotenv` loaded at startup
- `engine/recorder.py` — pynput mouse and keyboard recorder with macOS AX element
  lookup at click position; consecutive keystrokes batched into `type` events
- `engine/compiler.py` — raw event pipeline: noise filter → type-event grouping →
  VLM enrichment → `MacroProgram` JSON output
- `engine/vlm.py` — initial VLM stub (Anthropic-only, mock mode default)
- `engine/accessibility/macos.py` — macOS AX tree walker using `pyobjc`:
  BFS element search, coordinate lookup, click via `AXPress` action
- `engine/accessibility/windows.py` — Windows stub (raises `NotImplementedError`)
- `engine/requirements.txt` — `pynput`, `Pillow`, `python-dotenv`, `pyobjc` stack,
  `pytesseract`, `anthropic`, `openai`, `google-generativeai`, `requests`

---

## [0.0.2] — 2026-03-08 00:54 IST

### Added
- `package.json`, `tsconfig.json` (`skipLibCheck: true`), `vite.config.ts` — project
  scaffold with Electron + React + TypeScript + Vite
- `src/types/macro.ts` — canonical `MacroProgram` JSON schema (steps, targets,
  action types, execution metadata)
- `src/types/electron.d.ts` — `window.electronAPI` type declarations
- `db/schema.sql` — SQLite schema: `macros`, `execution_log`, `corrections` tables
- `electron/main.ts` — BrowserWindow setup, IPC registration, bridge lifecycle
- `electron/preload.ts` — `contextBridge` exposing `window.electronAPI` to renderer
- `electron/bridge.ts` — Python subprocess manager with line-buffered JSON IPC;
  auto-reconnect on crash
- `electron/ipc/storage.ts` — macro CRUD via `better-sqlite3`
- `electron/ipc/recorder.ts` — IPC handlers bridging renderer ↔ Python recorder
- `electron/ipc/compiler.ts` — IPC handlers for compile command
- `electron/ipc/executor.ts` — IPC handlers for execute / abort commands
- `src/App.tsx` — React Router shell with sidebar navigation
- `src/index.css` — global design system tokens (dark industrial palette,
  JetBrains Mono + Inter fonts)
- `src/main.tsx` — React root mount
- `index.html` — Electron renderer entry point
- `.gitignore` — covers `node_modules/`, `dist/`, `*.db`, `.env`, `__pycache__/`

---

## [0.0.1] — 2026-03-08 00:54 IST

### Added
- Initial repository setup: empty project skeleton, git init
