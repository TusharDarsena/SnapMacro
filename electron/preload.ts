import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  // Engine
  enginePing: () => ipcRenderer.invoke('engine:ping'),

  // Recording
  startRecording: () => ipcRenderer.invoke('recording:start'),
  stopRecording: () => ipcRenderer.invoke('recording:stop'),

  // Compilation
  compileMacro: (events: unknown[]) => ipcRenderer.invoke('compiler:compile', events),

  // Macros CRUD
  listMacros: () => ipcRenderer.invoke('macro:list'),
  getMacro: (id: string) => ipcRenderer.invoke('macro:get', id),
  saveMacro: (macro: unknown) => ipcRenderer.invoke('macro:save', macro),
  deleteMacro: (id: string) => ipcRenderer.invoke('macro:delete', id),
  getExecutionHistory: (macroId: string) => ipcRenderer.invoke('macro:execution-history', macroId),

  // Execution
  executeMacro: (macro: unknown) => ipcRenderer.invoke('macro:execute', macro),
  abortExecution: () => ipcRenderer.send('macro:abort'),
  resumeExecution: (payload: unknown) => ipcRenderer.invoke('execution:resume', payload),

  // Import/Export
  exportMacro: (macro: unknown) => ipcRenderer.invoke('macro:export', macro),
  importMacro: () => ipcRenderer.invoke('macro:import'),

  // Memory graph
  getMemoryGraph: () => ipcRenderer.invoke('memory:graph'),

  // Events
  onEngineEvent: (callback: (data: unknown) => void) => {
    ipcRenderer.on('engine-event', (_event, data) => callback(data));
  },
  onEngineReady: (callback: () => void) => {
    ipcRenderer.on('engine-ready', () => callback());
  },
  onEngineCrashed: (callback: () => void) => {
    ipcRenderer.on('engine-crashed', () => callback());
  },
  onRecordedEvent: (callback: (data: unknown) => void) => {
    ipcRenderer.on('recorded-event', (_event, data) => callback(data));
  },
  onExecutionProgress: (callback: (data: unknown) => void) => {
    ipcRenderer.on('execution-progress', (_event, data) => callback(data));
  },
  onExecutionStepComplete: (callback: (data: unknown) => void) => {
    ipcRenderer.on('execution-step-complete', (_event, data) => callback(data));
  },
  onExecutionPaused: (cb: (data: unknown) => void) => {
    ipcRenderer.on('execution-paused', (_e, data) => cb(data));
  },
  removeAllListeners: (channel: string) => {
    ipcRenderer.removeAllListeners(channel);
  },
});
