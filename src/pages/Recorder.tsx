import { useState, useEffect, useRef, useCallback } from 'react';
import { Circle, Square, Zap, AlertTriangle, Check, Save } from 'lucide-react';
import clsx from 'clsx';
import type { RecordedEvent, CompilationResult, MacroProgram } from '../types/macro';

interface Props {
  onOpenEditor: (id: string) => void;
}

export default function Recorder({ onOpenEditor }: Props) {
  const [isRecording, setIsRecording] = useState(false);
  const [events, setEvents] = useState<RecordedEvent[]>([]);
  const [compilationResult, setCompilationResult] = useState<CompilationResult | null>(null);
  const [isCompiling, setIsCompiling] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [macroName, setMacroName] = useState('');
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const handleRecordedEvent = useCallback((data: unknown) => {
    setEvents(prev => [...prev, data as RecordedEvent]);
    setTimeout(() => {
      if (logRef.current) {
        logRef.current.scrollTop = logRef.current.scrollHeight;
      }
    }, 50);
  }, []);

  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.onRecordedEvent(handleRecordedEvent);
    }
    return () => {
      window.electronAPI?.removeAllListeners('recorded-event');
    };
  }, [handleRecordedEvent]);

  useEffect(() => {
    return () => {
      if (isRecording) {
        window.electronAPI?.stopRecording().catch(() => {});
      }
    };
  }, [isRecording]);

  async function startRecording() {
    setError(null);
    setEvents([]);
    setCompilationResult(null);
    try {
      await window.electronAPI.startRecording();
      setIsRecording(true);
    } catch (e) {
      setError(String(e));
    }
  }

  async function stopAndCompile() {
    try {
      setIsRecording(false);
      const result = await window.electronAPI.stopRecording();
      const rawEvents = result?.events ?? events;
      setIsCompiling(true);
      const compiled = await window.electronAPI.compileMacro(rawEvents);
      setCompilationResult(compiled as CompilationResult);
    } catch (e) {
      setError(String(e));
    } finally {
      setIsCompiling(false);
    }
  }

  async function saveMacro() {
    if (!compilationResult?.macro || !macroName.trim()) return;
    setIsSaving(true);
    try {
      const macro: MacroProgram = {
        ...compilationResult.macro,
        name: macroName.trim(),
        updated_at: new Date().toISOString(),
      };
      await window.electronAPI.saveMacro(macro);
      setShowNamePrompt(false);
      onOpenEditor(macro.id);
    } catch (e) {
      setError(String(e));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="h-full flex flex-col" style={{ background: '#0d0d14' }}>
      {/* Header */}
      <div className="px-8 py-6 border-b flex items-center justify-between" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
        <div>
          <h1 className="text-2xl font-semibold text-white">Recorder</h1>
          <p className="text-sm mt-1" style={{ color: '#64748b' }}>Capture your workflow to compile a MacroProgram</p>
        </div>

        <div className="flex items-center gap-3">
          {!isRecording && !compilationResult && (
            <button
              onClick={startRecording}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all"
              style={{ background: '#e94560', color: '#fff' }}
            >
              <Circle size={14} />
              Start Recording
            </button>
          )}
          {isRecording && (
            <button
              onClick={stopAndCompile}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all"
              style={{ background: '#1a1a2e', color: '#e94560', border: '1px solid #e94560' }}
            >
              <Square size={14} />
              Stop & Compile
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-hidden flex">
        {/* Event log */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Status bar */}
          <div className="px-8 py-3 border-b flex items-center gap-3" style={{ borderColor: 'rgba(255,255,255,0.06)', background: '#111120' }}>
            <div className="flex items-center gap-2">
              {isRecording && <span className="w-2.5 h-2.5 rounded-full bg-red-500 pulse-red inline-block" />}
              <span className="text-xs font-mono" style={{ color: isRecording ? '#e94560' : '#64748b' }}>
                {isRecording ? 'RECORDING' : isCompiling ? 'COMPILING…' : 'IDLE'}
              </span>
            </div>
            <span className="text-xs font-mono px-2 py-0.5 rounded" style={{ background: '#1a1a2e', color: '#64748b' }}>
              {events.length} events
            </span>
          </div>

          {/* Events */}
          <div ref={logRef} className="flex-1 overflow-y-auto px-8 py-4 space-y-2">
            {events.length === 0 ? (
              <div className="text-center py-16" style={{ color: '#64748b' }}>
                <Circle size={32} className="mx-auto mb-4 opacity-20" />
                <p>No events captured yet</p>
                <p className="text-xs mt-1 opacity-60">Click "Start Recording" and perform actions</p>
              </div>
            ) : (
              events.map((ev, i) => <EventRow key={i} event={ev} index={i} />)
            )}
          </div>
        </div>

        {/* Compilation result sidebar */}
        {(compilationResult || isCompiling) && (
          <div
            className="w-96 border-l overflow-y-auto flex flex-col"
            style={{ borderColor: 'rgba(255,255,255,0.06)', background: '#111120' }}
          >
            <div className="px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              <h2 className="font-semibold text-white text-sm flex items-center gap-2">
                <Zap size={14} color="#e94560" />
                Compilation Result
              </h2>
            </div>

            {isCompiling && (
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center" style={{ color: '#64748b' }}>
                  <div className="w-8 h-8 border-2 border-t-transparent rounded-full mx-auto mb-3 animate-spin" style={{ borderColor: '#e94560', borderTopColor: 'transparent' }} />
                  <p className="text-sm">Compiling…</p>
                </div>
              </div>
            )}

            {compilationResult && !isCompiling && (
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                {/* Status */}
                <div className={clsx(
                  'flex items-center gap-2 px-3 py-2 rounded-lg text-sm',
                  compilationResult.success ? 'text-green-400' : 'text-red-400'
                )}
                  style={{ background: compilationResult.success ? 'rgba(0,184,148,0.1)' : 'rgba(225,112,85,0.1)' }}>
                  {compilationResult.success ? <Check size={14} /> : <AlertTriangle size={14} />}
                  {compilationResult.success ? 'Compilation successful' : 'Compilation failed'}
                </div>

                {/* Stats */}
                {compilationResult.success && compilationResult.stats && (
                  <div className="rounded-lg p-3 space-y-2" style={{ background: '#1a1a2e' }}>
                    {[
                      ['Raw events', compilationResult.stats.raw_events],
                      ['Compiled steps', compilationResult.stats.compiled_steps],
                      ['Removed (noise)', compilationResult.stats.removed_redundant],
                      ['VLM enriched', compilationResult.stats.enriched_by_vlm],
                    ].map(([k, v]) => (
                      <div key={String(k)} className="flex justify-between text-xs">
                        <span style={{ color: '#64748b' }}>{k}</span>
                        <span className="font-mono text-white">{v}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Warnings */}
                {compilationResult.warnings.length > 0 && (
                  <div>
                    <p className="text-xs font-medium mb-2" style={{ color: '#fdcb6e' }}>Warnings ({compilationResult.warnings.length})</p>
                    <div className="space-y-1">
                      {compilationResult.warnings.map((w, i) => (
                        <p key={i} className="text-xs font-mono px-2 py-1 rounded" style={{ background: 'rgba(253,203,110,0.08)', color: '#fdcb6e' }}>{w}</p>
                      ))}
                    </div>
                  </div>
                )}

                {/* Errors */}
                {compilationResult.errors.length > 0 && (
                  <div>
                    <p className="text-xs font-medium mb-2 text-red-400">Errors</p>
                    {compilationResult.errors.map((e, i) => (
                      <p key={i} className="text-xs font-mono" style={{ color: '#e17055' }}>{e}</p>
                    ))}
                  </div>
                )}

                {/* Steps preview */}
                {compilationResult.macro?.steps && (
                  <div>
                    <p className="text-xs font-medium mb-2 text-white">Steps</p>
                    <div className="space-y-1.5">
                      {compilationResult.macro.steps.map((step, i) => (
                        <div key={step.id} className="text-xs px-3 py-2 rounded-lg" style={{ background: '#1a1a2e' }}>
                          <span className="font-mono mr-2" style={{ color: '#64748b' }}>{i + 1}.</span>
                          <span className="font-mono text-xs px-1.5 py-0.5 rounded mr-2" style={{ background: getActionColor(step.action), color: '#fff' }}>{step.action}</span>
                          <span style={{ color: '#cbd5e1' }}>{step.description}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Save button */}
                {compilationResult.success && (
                  <div className="pt-2">
                    {!showNamePrompt ? (
                      <button
                        onClick={() => setShowNamePrompt(true)}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold"
                        style={{ background: '#e94560', color: '#fff' }}
                      >
                        <Save size={14} />
                        Save Macro
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={macroName}
                          onChange={e => setMacroName(e.target.value)}
                          placeholder="Enter macro name…"
                          className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                          style={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,0.1)', color: '#fff' }}
                          onKeyDown={e => e.key === 'Enter' && saveMacro()}
                          autoFocus
                        />
                        <div className="flex gap-2">
                          <button
                            onClick={saveMacro}
                            disabled={!macroName.trim() || isSaving}
                            className="flex-1 px-3 py-2 rounded-lg text-xs font-semibold disabled:opacity-50"
                            style={{ background: '#e94560', color: '#fff' }}
                          >
                            {isSaving ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            onClick={() => setShowNamePrompt(false)}
                            className="px-3 py-2 rounded-lg text-xs"
                            style={{ background: '#1a1a2e', color: '#64748b' }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="px-8 py-3 border-t text-xs font-mono flex items-center gap-2" style={{ borderColor: 'rgba(255,255,255,0.06)', background: 'rgba(233,69,96,0.08)', color: '#e94560' }}>
          <AlertTriangle size={12} />
          {error}
        </div>
      )}
    </div>
  );
}

function EventRow({ event, index }: { event: RecordedEvent; index: number }) {
  const time = new Date(event.timestamp).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const ax = event.ax_element;

  return (
    <div
      className="flex items-start gap-3 px-4 py-3 rounded-lg text-xs"
      style={{ background: '#111120', border: '1px solid rgba(255,255,255,0.04)' }}
    >
      <span className="font-mono shrink-0" style={{ color: '#475569' }}>{String(index + 1).padStart(3, '0')}</span>
      <span
        className="px-1.5 py-0.5 rounded font-mono shrink-0"
        style={{ background: getEventColor(event.event_type), color: '#fff', fontSize: '10px' }}
      >
        {event.event_type}
      </span>
      <div className="flex-1 min-w-0">
        <span className="font-semibold text-white">{event.app_name}</span>
        {ax && (
          <span style={{ color: '#64748b' }}>
            {' · '}{ax.role}{ax.label ? ` "${ax.label}"` : ''}
          </span>
        )}
        {event.keyboard_value && (
          <span className="font-mono ml-1" style={{ color: '#93c5fd' }}>"{event.keyboard_value.slice(0, 30)}{event.keyboard_value.length > 30 ? '…' : ''}"</span>
        )}
      </div>
      <span className="shrink-0 font-mono" style={{ color: '#475569' }}>{time}</span>
    </div>
  );
}

function getEventColor(type: string): string {
  const map: Record<string, string> = {
    click: '#0f3460',
    type: '#065f46',
    key: '#4c1d95',
    app_focus: '#78350f',
  };
  return map[type] ?? '#1e293b';
}

function getActionColor(action: string): string {
  const map: Record<string, string> = {
    click: '#1d4ed8',
    type: '#065f46',
    key: '#5b21b6',
    focus_app: '#92400e',
    wait_element: '#92400e',
    screenshot_verify: '#701a75',
    open_url: '#0e7490',
    run_script: '#1a1a2e',
  };
  return map[action] ?? '#374151';
}
