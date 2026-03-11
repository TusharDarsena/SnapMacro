# SnapMacro 3.0

**Desktop automation via macOS Accessibility API — record once, replay deterministically, no API calls at runtime.**

SnapMacro converts a human demonstration into a compiled `MacroProgram`: a structured, serializable JSON artifact that can be replayed in milliseconds using native Accessibility API calls. Unlike screenshot-loop VLM agents that call a vision model on every step, a compiled macro runs entirely offline at near-zero cost.

---

## Core Thesis

```
demonstration  →  MacroCompiler  →  MacroProgram (JSON)  →  deterministic replay
```

1. **Record** — pynput captures every click, keypress, and app-focus event, paired with the AX (Accessibility) element under the cursor.
2. **Compile** — raw events are denoised, grouped, optionally enriched by a VLM, and assembled into a typed `MacroProgram` with semantic targets.
3. **Execute** — the `MacroExecutor` replays each step through the Accessibility API (BFS AX tree lookup), falling back to AppleScript, then OCR stub if the element is not found.

---

## Architecture

```
┌─────────────────────────────────────────────┐
│                Electron Shell               │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
│  │Dashboard │  │Recorder  │  │ Editor   │  │
│  └──────────┘  └──────────┘  └──────────┘  │
│        React + ReactFlow + Zustand          │
│                  ↕ IPC (contextBridge)      │
│  ┌──────────────────────────────────────┐   │
│  │         electron/main.ts             │   │
│  │  ipc/storage  ipc/recorder           │   │
│  │  ipc/compiler ipc/executor           │   │
│  └──────────────┬───────────────────────┘   │
└─────────────────┼───────────────────────────┘
                  │ stdin/stdout (newline-delimited JSON)
┌─────────────────┴───────────────────────────┐
│              Python Engine                  │
│  engine/main.py  (command dispatcher)       │
│  ├── recorder.py  (pynput + AX lookup)      │
│  ├── compiler.py  (MacroCompiler)           │
│  ├── executor.py  (MacroExecutor)           │
│  ├── vlm.py       (multi-provider VLM)       │
│  └── accessibility/                         │
│       ├── macos.py   (AXUIElement BFS)      │
│       └── windows.py (stubs)               │
└─────────────────────────────────────────────┘
```

### IPC Protocol

Electron spawns the Python engine as a child process. All communication is newline-delimited JSON over stdin/stdout.

**Command (Electron → Python):**
```json
{ "id": "req-123", "command": "EXECUTE", "payload": { "macro": { ... } } }
```

**Response (Python → Electron):**
```json
{ "id": "req-123", "status": "ok", "data": { ... } }
```

**Unsolicited events (Python → Electron, no `id`):**
```json
{ "event": "EXECUTION_PROGRESS", "data": { "status": "running", ... } }
{ "event": "RECORDED_EVENT", "data": { "event_type": "click", ... } }
{ "event": "ENGINE_READY", "data": {} }
```

---

## MacroProgram Schema

Every compiled macro is a single JSON document conforming to this schema (defined in `src/types/macro.ts`):

```typescript
interface MacroProgram {
  id: string;              // UUID
  name: string;
  description: string;
  version: string;         // Semver
  created_at: string;      // ISO 8601
  updated_at: string;
  permissions: PermissionManifest;
  steps: MacroStep[];
  variables: Record<string, string>;  // e.g. { RECIPIENT: "user@example.com" }
  tags: string[];
  execution_stats: {
    run_count: number;
    avg_duration_ms: number;
    success_rate: number;
    last_run: string | null;
  };
}

interface MacroStep {
  id: string;
  action: 'click' | 'type' | 'key' | 'focus_app' | 'wait_element'
        | 'wait_condition' | 'screenshot_verify' | 'open_url' | 'run_script';
  target?: SemanticTarget;
  value?: string;
  wait_ms?: number;
  description: string;
  on_failure: 'pause' | 'skip' | 'abort' | 'fallback';
  fallback_step_id?: string;
}

interface SemanticTarget {
  app_name: string;
  role: string;             // AXButton, AXTextField, AXMenuItem, …
  label?: string;
  value?: string;
  parent_label?: string;
  index?: number;
  fallback_ocr?: string;
  confidence_threshold: number;  // 0.0 – 1.0
}
```

---

## Project Structure

```
snapmacro/
├── electron/
│   ├── main.ts          # BrowserWindow, IPC registration, bridge.start()
│   ├── preload.ts       # contextBridge → window.electronAPI
│   ├── bridge.ts        # PythonBridge (EventEmitter + line-buffered JSON)
│   └── ipc/
│       ├── storage.ts   # macro:list / macro:get / macro:save / macro:delete
│       ├── recorder.ts  # recording:start / recording:stop
│       ├── compiler.ts  # compiler:compile
│       └── executor.ts  # macro:execute / macro:abort
├── src/
│   ├── App.tsx          # Sidebar nav, engine status badge, page router
│   ├── index.css        # CSS variables, custom scrollbar, pulse animation
│   ├── main.tsx         # React entry point
│   ├── types/
│   │   ├── macro.ts     # MacroProgram, MacroStep, SemanticTarget, …
│   │   └── electron.d.ts# window.electronAPI global types
│   ├── pages/
│   │   ├── Dashboard.tsx   # Macro list, stats, delete, open-in-editor
│   │   ├── Recorder.tsx    # Start/stop recording, live event log, compile, save
│   │   ├── Editor.tsx      # ReactFlow flowchart, execution controls, step inspector
│   │   └── Benchmark.tsx   # Side-by-side timing comparison, bar chart
│   └── components/
│       ├── MacroNode.tsx       # Custom ReactFlow node (action type colors)
│       ├── ExecutionLog.tsx    # Per-step log with status icons and durations
│       └── PermissionBadge.tsx # Permission manifest display
├── engine/
│   ├── main.py          # Command dispatcher, stdin loop, emit()
│   ├── recorder.py      # pynput mouse+keyboard recorder, AX element lookup
│   ├── compiler.py      # MacroCompiler: filter → group → enrich → assemble
│   ├── executor.py      # MacroExecutor: AX API → AppleScript → OCR fallback chain
│   ├── vlm.py           # VLM enrichment (mock | anthropic | openai | gemini | ollama)
│   ├── requirements.txt
│   └── accessibility/
│       ├── macos.py     # AXUIElement BFS, CGEvent text injection
│       └── windows.py   # Stubs (NotImplementedError)
├── db/
│   └── schema.sql       # macros, execution_log, corrections tables
├── demo/
│   ├── gmail_demo_macro.json  # Pre-built 5-step Gmail compose macro
│   ├── seed.js                # Seeds demo macro into SQLite
│   ├── benchmark.py           # Standalone benchmark table (terminal)
│   └── run_demo.sh            # Full demo: deps → benchmark → seed → launch
├── .env.example     # template — copy to .env and fill in keys
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Prerequisites

| Requirement | Version | Notes |
|---|---|---|
| macOS | 12+ (Monterey) | Primary platform. Windows stubs only. |
| Node.js | 18+ | LTS recommended |
| Python | 3.10+ | Type hints throughout |
| Xcode Command Line Tools | latest | Required for native module compilation |

---

## Installation

### 1. Clone and install Node dependencies

```bash
git clone <repo-url>
cd snapmacro
npm install
```

### 2. Rebuild native modules for Electron

`better-sqlite3` ships a native `.node` binary that must match Electron's V8 version:

```bash
npx @electron/rebuild -f -w better-sqlite3
```

### 3. Install Python dependencies

```bash
cd engine
pip install -r requirements.txt
cd ..
```

> **macOS note:** `pyobjc-framework-ApplicationServices` and `pyobjc-framework-Quartz` require macOS. On other platforms the engine stubs will raise `NotImplementedError`.

### 4. Configure environment

```bash
cp .env.example .env
```

Then open `.env` and fill in the key(s) you need. The full set of options:

```env
# VLM_MODE: "mock" = no API calls (default, use for dev + demo)
#           "api"  = real vision model call
VLM_MODE=mock

# VLM_PROVIDER (only used when VLM_MODE=api):
#   anthropic  → Claude claude-sonnet-4-6  (needs ANTHROPIC_API_KEY)
#   openai     → GPT-4o             (needs OPENAI_API_KEY)
#   gemini     → Gemini 1.5 Flash   (needs GEMINI_API_KEY) — cheapest option
#   ollama     → LLaVA local model  (no key needed, needs Ollama running)
VLM_PROVIDER=anthropic

ANTHROPIC_API_KEY=your_anthropic_key_here
OPENAI_API_KEY=your_openai_key_here
GEMINI_API_KEY=your_gemini_key_here

SNAPMACRO_PORT=7433
```

Only the key matching your chosen `VLM_PROVIDER` is used — you can leave the others as placeholders. `mock` mode requires no key at all.

### 5. Grant macOS permissions

SnapMacro requires two privacy permissions. Go to **System Preferences → Privacy & Security** and grant access for both Electron and Python to:

- **Accessibility** — required to read AX element trees and execute clicks
- **Input Monitoring** — required for the pynput keyboard/mouse recorder

---

## Running

### Development (hot reload)

```bash
npm run dev
```

This runs Vite (renderer on `http://localhost:5173`) and Electron concurrently. DevTools open in a detached window automatically.

### Production build

```bash
npm run build   # tsc + vite → dist/
npm start       # electron .
```

### Demo (seed + launch)

```bash
chmod +x demo/run_demo.sh
./demo/run_demo.sh
```

This script:
1. Installs Python deps
2. Prints the benchmark comparison table in the terminal
3. Seeds the Gmail demo macro into SQLite
4. Launches the app in dev mode

To seed the demo macro manually:
```bash
node demo/seed.js
```

---

## Usage

### Recording a macro

1. Navigate to **Recorder** in the sidebar.
2. Click **Start Recording** — the engine begins capturing mouse and keyboard events via pynput, annotating each with the AX element under the cursor.
3. Perform your workflow in any application.
4. Click **Stop & Compile** — the `MacroCompiler` runs automatically:
   - Filters sub-50ms duplicate clicks and modifier-only keystrokes
   - Merges consecutive type events in the same app into a single `type` step
   - Enriches unlabeled click targets via VLM (mock by default)
   - Builds a `PermissionManifest` from the step set
5. Review the compilation stats and step list in the sidebar.
6. Enter a name and click **Save Macro**.

### Editing and running a macro

1. From the **Dashboard**, click **Open** on any macro.
2. The **Editor** page shows a ReactFlow flowchart — one node per step, color-coded by action type.
3. Click any node to inspect its `SemanticTarget`, `on_failure` policy, and raw JSON.
4. Click **Run Macro** to execute. Steps animate through `pending → running → success/failed` states in real time, and the execution log panel appears at the bottom.
5. Click **Abort** to cancel mid-run.
6. The macro name is inline-editable (click the pencil icon in the toolbar).

### Benchmark

The **Benchmark** page provides a side-by-side comparison of SnapMacro vs. a screenshot-loop VLM agent baseline:

- Click **Run Live Benchmark** to execute the 5-step benchmark macro and record actual per-step timing.
- The speedup multiplier (e.g. `85x`) is computed from real measured latency vs. the simulated 5–15 s/step baseline for screenshot-loop agents.
- A recharts bar chart shows per-step timing for both approaches.

---

## Execution Fallback Chain

When executing a `click` step on macOS, the executor tries three strategies in order:

```
1. Accessibility API  — BFS walk of AXUIElement tree, match by role + label
        ↓ (if no match)
2. AppleScript        — osascript tell block, match by title/role
        ↓ (if no match)
3. OCR                — screenshot + pytesseract (stub, returns False in this build)
```

Key steps (`type`, `key`, `focus_app`, `open_url`) bypass this chain and use direct API calls.

Each step's `on_failure` field controls what happens when all strategies fail:
- `pause` — execution pauses and waits for user input
- `skip` — step is skipped, execution continues
- `abort` — execution stops immediately
- `fallback` — jumps to `fallback_step_id`

---

## VLM Enrichment

During compilation, clicks on elements with no accessibility label are optionally enriched with a vision model. Enrichment adds `visual_context`, `suggested_label`, and `suggested_role` to the step.

The active provider is controlled entirely by environment variables — no code changes needed to switch.

| `VLM_MODE` | `VLM_PROVIDER` | Model | Key needed | Cost |
|---|---|---|---|---|
| `mock` (default) | — | None | No | $0 |
| `api` | `anthropic` | Claude claude-sonnet-4-6 | `ANTHROPIC_API_KEY` | ~$0.003/call |
| `api` | `openai` | GPT-4o | `OPENAI_API_KEY` | ~$0.005/call |
| `api` | `gemini` | Gemini 1.5 Flash | `GEMINI_API_KEY` | ~$0.001/call |
| `api` | `ollama` | LLaVA (local) | None | $0 |

**Ollama setup** (one-time): install from [ollama.ai](https://ollama.ai) then run `ollama pull llava`. After that it works with no internet connection.

If `VLM_PROVIDER` is set to an unknown value, the engine prints a warning and falls back to `mock` — it will never crash on a bad provider.

The `source` field on every enrichment result records which provider actually fired (`"mock"`, `"anthropic"`, `"openai"`, `"gemini"`, or `"ollama"`). Check it in the compiled `MacroProgram` JSON or the Recorder sidebar stats to confirm the right one was used.

---

## Database

SnapMacro stores all data in a local SQLite file (`snapmacro.db`) using `better-sqlite3`.

| Table | Purpose |
|---|---|
| `macros` | Full `MacroProgram` JSON, indexed by `updated_at` |
| `execution_log` | Per-run log with step-level results and strategy breakdown |
| `corrections` | RLHF correction pairs (original vs. corrected `SemanticTarget`) |

The schema is in `db/schema.sql` and is applied idempotently (`CREATE TABLE IF NOT EXISTS`).

---

## Design System

| Token | Value |
|---|---|
| Background | `#0d0d14` |
| Sidebar | `#111120` |
| Cards | `#1a1a2e` |
| Accent red | `#e94560` |
| Deep blue | `#0f3460` |
| Body font | Inter |
| Code/mono font | JetBrains Mono |

Node colors in the Editor flowchart are keyed to action type (click = blue, type = green, key = purple, focus\_app = amber, etc.) and override with execution status colors (success = teal ring, failed = orange ring, running = red pulse).

---

## What is NOT implemented (midterm scope)

The following features from the full spec are stubbed or omitted:

| Feature | Status |
|---|---|
| OCR fallback (`pytesseract`) | Stub — `_try_ocr_click` always returns `False` |
| Windows Accessibility API | Stubs — all methods raise `NotImplementedError` |
| Marketplace / macro sharing | Not implemented |
| Workflow Memory Graph | Not implemented |
| RLHF correction loop | Schema exists, UI not built |

---

## Development Notes

- **TypeScript** — strict mode, `noUnusedLocals`, `skipLibCheck` (required for reactflow v11 + React 19 type compat)
- **Python** — type hints on all functions, Python 3.10+ union syntax (`X | Y`)
- **No silent errors** — all IPC errors propagate as rejected Promises; all Python exceptions are caught and returned as `{ status: "error", error: "..." }`
- **VLM default is mock** — no API calls are made unless `VLM_MODE=api` is set explicitly

---

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for the full history of changes.
