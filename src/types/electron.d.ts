// Global type declarations for Electron IPC API exposed via contextBridge

interface MemoryGraphNode {
  id: string;
  app_name: string;
  total_executions: number;
}

interface MemoryGraphEdge {
  id: string;
  from_app: string;
  to_app: string;
  action: string;
  macro_id: string;
  timestamp: string;
  weight: number;
}

interface ElectronAPI {
  enginePing: () => Promise<unknown>;
  startRecording: () => Promise<unknown>;
  stopRecording: () => Promise<{ events: unknown[] }>;
  compileMacro: (events: unknown[]) => Promise<unknown>;
  listMacros: () => Promise<MacroListItem[]>;
  getMacro: (id: string) => Promise<unknown>;
  saveMacro: (macro: unknown) => Promise<{ ok: boolean }>;
  deleteMacro: (id: string) => Promise<{ ok: boolean }>;
  getExecutionHistory: (macroId: string) => Promise<unknown[]>;
  executeMacro: (macro: unknown) => Promise<unknown>;
  abortExecution: () => void;
  resumeExecution: (payload: unknown) => Promise<unknown>;
  exportMacro: (macro: unknown) => Promise<{ ok: boolean }>;
  importMacro: () => Promise<unknown>;
  getMemoryGraph: () => Promise<{ nodes: MemoryGraphNode[]; edges: MemoryGraphEdge[] }>;
  onEngineEvent: (callback: (data: unknown) => void) => void;
  onEngineReady: (callback: () => void) => void;
  onEngineCrashed: (callback: () => void) => void;
  onRecordedEvent: (callback: (data: unknown) => void) => void;
  onExecutionProgress: (callback: (data: unknown) => void) => void;
  onExecutionStepComplete: (callback: (data: unknown) => void) => void;
  onExecutionPaused: (cb: (data: unknown) => void) => void;
  removeAllListeners: (channel: string) => void;
}

interface MacroListItem {
  id: string;
  name: string;
  description: string;
  updated_at: string;
  version: string;
  step_count: number;
  tags: string[];
  execution_stats: {
    run_count: number;
    avg_duration_ms: number;
    success_rate: number;
    last_run: string | null;
  };
}

declare interface Window {
  electronAPI: ElectronAPI;
}
