import { useState, useEffect, useCallback, useRef } from 'react';
import ReactFlow, { Background, Controls, MiniMap, useNodesState, useEdgesState } from 'reactflow';
import 'reactflow/dist/style.css';
import type { MacroProgram, ExecutionState, MacroStep } from '../types/macro';
import MacroNode from '../components/MacroNode';
import ExecutionLog from '../components/ExecutionLog';
import PermissionBadge from '../components/PermissionBadge';
import { Play, Square, AlertTriangle, ChevronRight, Edit2, Check, Download, SkipForward, RotateCcw } from 'lucide-react';

const nodeTypes = { macroNode: MacroNode };

interface Props {
  macroId: string | null;
}

interface PausedStep {
  step_id: string;
  step_description: string;
  target: Record<string, unknown>;
  screenshot_b64: string;
}

export default function Editor({ macroId }: Props) {
  const [macro, setMacro] = useState<MacroProgram | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedStep, setSelectedStep] = useState<MacroStep | null>(null);
  const [execState, setExecState] = useState<ExecutionState | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState('');
  const [pausedStep, setPausedStep] = useState<PausedStep | null>(null);
  const [stepThroughMode, setStepThroughMode] = useState(false);
  const [stepThroughIndex, setStepThroughIndex] = useState(0);
  const [stepThroughWaiting, setStepThroughWaiting] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load macro
  useEffect(() => {
    if (!macroId) return;
    window.electronAPI?.getMacro(macroId).then((m) => {
      const mp = m as MacroProgram;
      setMacro(mp);
      setNameValue(mp.name);
      buildGraph(mp, {});
    }).catch(e => setError(String(e)));
  }, [macroId]);

  function buildGraph(mp: MacroProgram, statusMap: Record<string, string>, stepThroughIdx?: number) {
    const newNodes = mp.steps.map((step, i) => ({
      id: step.id,
      type: 'macroNode',
      position: { x: 300, y: i * 160 },
      data: {
        step,
        stepIndex: i,
        executionStatus: stepThroughIdx !== undefined && i === stepThroughIdx
          ? 'step_through'
          : (statusMap[step.id] ?? 'pending') as 'success' | 'failed' | 'running' | 'pending' | 'step_through',
      },
    }));

    const newEdges = mp.steps.slice(0, -1).map((step, i) => ({
      id: `e${i}`,
      source: step.id,
      target: mp.steps[i + 1].id,
      style: { stroke: 'rgba(255,255,255,0.15)', strokeWidth: 1.5 },
      animated: false,
    }));

    setNodes(newNodes);
    setEdges(newEdges);
  }

  // Listen for execution progress
  const handleProgress = useCallback((data: unknown) => {
    const state = data as ExecutionState;
    setExecState(state);

    if (macro) {
      const statusMap: Record<string, string> = {};
      state.log.forEach(entry => {
        statusMap[entry.step_id] = entry.status;
      });
      const currentStep = macro.steps[state.current_step_index];
      if (currentStep && state.status === 'running') {
        statusMap[currentStep.id] = 'running';
      }
      buildGraph(macro, statusMap);
    }

    if (state.status === 'failed' || state.status === 'complete') {
      setIsRunning(false);
      setStepThroughWaiting(false);
    }
    if (state.status === 'complete' && stepThroughMode) {
      setStepThroughWaiting(true);
    }
  }, [macro, stepThroughMode]);

  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.onExecutionProgress(handleProgress);
    }
    return () => {
      window.electronAPI?.removeAllListeners('execution-progress');
    };
  }, [handleProgress]);

  // Listen for EXECUTION_PAUSED
  useEffect(() => {
    if (window.electronAPI?.onExecutionPaused) {
      window.electronAPI.onExecutionPaused((data: unknown) => {
        setPausedStep(data as PausedStep);
      });
    }
    return () => {
      window.electronAPI?.removeAllListeners('execution-paused');
    };
  }, []);

  async function runMacro() {
    if (!macro) return;
    setIsRunning(true);
    setExecState(null);
    setError(null);
    setStepThroughMode(false);
    buildGraph(macro, {});
    try {
      await window.electronAPI.executeMacro(macro);
    } catch (e) {
      setError(String(e));
      setIsRunning(false);
    }
  }

  async function runStepThrough() {
    if (!macro || macro.steps.length === 0) return;
    setStepThroughMode(true);
    setStepThroughIndex(0);
    setStepThroughWaiting(false);
    setIsRunning(true);
    setExecState(null);
    setError(null);
    buildGraph(macro, {}, 0);
    try {
      const singleStepMacro = { ...macro, steps: [macro.steps[0]] };
      await window.electronAPI.executeMacro(singleStepMacro);
    } catch (e) {
      setError(String(e));
      setIsRunning(false);
      setStepThroughMode(false);
    }
  }

  async function nextStep() {
    if (!macro) return;
    const nextIdx = stepThroughIndex + 1;
    if (nextIdx >= macro.steps.length) {
      setIsRunning(false);
      setStepThroughMode(false);
      setStepThroughWaiting(false);
      return;
    }
    setStepThroughIndex(nextIdx);
    setStepThroughWaiting(false);
    buildGraph(macro, {}, nextIdx);
    try {
      const singleStepMacro = { ...macro, steps: [macro.steps[nextIdx]] };
      await window.electronAPI.executeMacro(singleStepMacro);
    } catch (e) {
      setError(String(e));
      setIsRunning(false);
      setStepThroughMode(false);
    }
  }

  async function abortMacro() {
    window.electronAPI.abortExecution();
    setIsRunning(false);
    setStepThroughMode(false);
    setStepThroughWaiting(false);
  }

  async function saveName() {
    if (!macro || !nameValue.trim()) return;
    const updated = { ...macro, name: nameValue.trim(), updated_at: new Date().toISOString() };
    await window.electronAPI.saveMacro(updated);
    setMacro(updated);
    setEditingName(false);
  }

  async function exportMacro() {
    if (!macro) return;
    try {
      await window.electronAPI.exportMacro(macro);
    } catch (e) {
      setError(String(e));
    }
  }

  function handleStepUpdate(updatedStep: MacroStep) {
    if (!macro) return;
    const updatedSteps = macro.steps.map(s => s.id === updatedStep.id ? updatedStep : s);
    const updatedMacro = { ...macro, steps: updatedSteps, updated_at: new Date().toISOString() };
    setMacro(updatedMacro);
    setSelectedStep(updatedStep);
    buildGraph(updatedMacro, {});

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      window.electronAPI.saveMacro(updatedMacro).catch(console.error);
    }, 500);
  }

  async function resumeExecution(correctedTarget: unknown) {
    if (!pausedStep) return;
    setPausedStep(null);
    try {
      await window.electronAPI.resumeExecution({
        macroId: macro?.id ?? '',
        stepId: pausedStep.step_id,
        correctedTarget,
      });
    } catch (e) {
      setError(String(e));
    }
  }

  if (!macroId) {
    return (
      <div className="h-full flex items-center justify-center" style={{ background: '#0d0d14', color: '#64748b' }}>
        <div className="text-center">
          <ChevronRight size={32} className="mx-auto mb-3 opacity-20" />
          <p>No macro selected</p>
          <p className="text-xs mt-1 opacity-60">Open a macro from the Dashboard</p>
        </div>
      </div>
    );
  }

  if (!macro) {
    return (
      <div className="h-full flex items-center justify-center" style={{ background: '#0d0d14', color: '#64748b' }}>
        Loading…
      </div>
    );
  }

  return (
    <div className="h-full flex overflow-hidden" style={{ background: '#0d0d14' }}>
      {/* Flow canvas */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="px-6 py-3 border-b flex items-center gap-4" style={{ borderColor: 'rgba(255,255,255,0.06)', background: '#111120' }}>
          {editingName ? (
            <div className="flex items-center gap-2">
              <input
                value={nameValue}
                onChange={e => setNameValue(e.target.value)}
                className="px-2 py-1 rounded text-sm outline-none text-white"
                style={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,0.15)' }}
                onKeyDown={e => e.key === 'Enter' && saveName()}
                autoFocus
              />
              <button onClick={saveName} className="text-green-400"><Check size={14} /></button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h1 className="font-semibold text-white text-sm">{macro.name}</h1>
              <button onClick={() => setEditingName(true)} style={{ color: '#475569' }}><Edit2 size={12} /></button>
            </div>
          )}
          <span className="text-xs font-mono px-2 py-1 rounded" style={{ background: '#1a1a2e', color: '#64748b' }}>
            {macro.steps.length} steps
          </span>

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={exportMacro}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold"
              style={{ background: '#1a1a2e', color: '#64748b', border: '1px solid rgba(255,255,255,0.08)' }}
            >
              <Download size={12} />
              Export
            </button>
            {!isRunning ? (
              <>
                <button
                  onClick={runMacro}
                  className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold"
                  style={{ background: '#e94560', color: '#fff' }}
                >
                  <Play size={12} />
                  Run Macro
                </button>
                <button
                  onClick={runStepThrough}
                  className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold"
                  style={{ background: '#0f3460', color: '#93c5fd', border: '1px solid #1d4ed8' }}
                >
                  <ChevronRight size={12} />
                  Step Through
                </button>
              </>
            ) : (
              <>
                {stepThroughMode && stepThroughWaiting && (
                  <button
                    onClick={nextStep}
                    className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold"
                    style={{ background: '#0f3460', color: '#93c5fd', border: '1px solid #1d4ed8' }}
                  >
                    <ChevronRight size={12} />
                    Next Step →
                  </button>
                )}
                <button
                  onClick={abortMacro}
                  className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold"
                  style={{ background: '#1a1a2e', color: '#e94560', border: '1px solid #e94560' }}
                >
                  <Square size={12} />
                  Abort
                </button>
              </>
            )}
          </div>
        </div>

        {/* React Flow */}
        <div className="flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            nodeTypes={nodeTypes}
            onNodeClick={(_e, node) => setSelectedStep(node.data.step as MacroStep)}
            fitView
            fitViewOptions={{ padding: 0.3 }}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="rgba(255,255,255,0.03)" gap={24} />
            <Controls style={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,0.06)' }} />
            <MiniMap
              style={{ background: '#111120', border: '1px solid rgba(255,255,255,0.06)' }}
              nodeColor={() => '#1a1a2e'}
            />
          </ReactFlow>
        </div>

        {/* Execution log panel */}
        {execState && (
          <div
            className="border-t max-h-48 overflow-y-auto px-6 py-4"
            style={{ borderColor: 'rgba(255,255,255,0.06)', background: '#0d0d14' }}
          >
            <ExecutionLog
              log={execState.log}
              totalDurationMs={execState.duration_ms}
              status={execState.status}
            />
          </div>
        )}

        {/* Variable editor */}
        {macro.variables && Object.keys(macro.variables).length > 0 && (
          <VariableEditor macro={macro} onSave={(updated) => {
            setMacro(updated);
            window.electronAPI.saveMacro(updated).catch(console.error);
          }} />
        )}
      </div>

      {/* Right sidebar: step details */}
      <div
        className="w-72 border-l overflow-y-auto flex flex-col"
        style={{ borderColor: 'rgba(255,255,255,0.06)', background: '#111120' }}
      >
        <div className="px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          <h2 className="text-sm font-semibold text-white">
            {selectedStep ? 'Step Details' : 'Permissions'}
          </h2>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {!selectedStep ? (
            <>
              <PermissionBadge permissions={macro.permissions} />
              <div className="text-xs" style={{ color: '#64748b' }}>
                Click a step node to inspect its details
              </div>
            </>
          ) : (
            <StepDetails
              step={selectedStep}
              onUpdate={handleStepUpdate}
              onClose={() => setSelectedStep(null)}
            />
          )}
        </div>
      </div>

      {/* RLHF pause modal */}
      {pausedStep && (
        <div
          className="absolute inset-0 flex items-center justify-center z-50"
          style={{ background: 'rgba(0,0,0,0.7)' }}
        >
          <div
            className="w-[480px] rounded-2xl border p-6 space-y-4"
            style={{ background: '#111120', borderColor: 'rgba(233,69,96,0.4)' }}
          >
            <div>
              <h3 className="text-white font-semibold text-sm mb-1">Step Paused — Manual Correction Needed</h3>
              <p className="text-xs" style={{ color: '#64748b' }}>{pausedStep.step_description}</p>
            </div>
            {pausedStep.screenshot_b64 && (
              <img
                src={`data:image/png;base64,${pausedStep.screenshot_b64}`}
                alt="Screenshot at pause"
                className="w-full rounded-lg"
                style={{ maxHeight: 240, objectFit: 'contain', background: '#0d0d14' }}
              />
            )}
            <div className="flex gap-3">
              <button
                onClick={() => resumeExecution(null)}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold"
                style={{ background: '#1a1a2e', color: '#64748b', border: '1px solid rgba(255,255,255,0.08)' }}
              >
                <SkipForward size={12} />
                Skip Step
              </button>
              <button
                onClick={() => resumeExecution(pausedStep.target)}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold"
                style={{ background: '#e94560', color: '#fff' }}
              >
                <RotateCcw size={12} />
                Retry Original
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-2 rounded-lg text-xs"
          style={{ background: 'rgba(233,69,96,0.15)', border: '1px solid rgba(233,69,96,0.3)', color: '#e94560' }}
        >
          <AlertTriangle size={12} />
          {error}
        </div>
      )}
    </div>
  );
}

function StepDetails({
  step,
  onUpdate,
  onClose,
}: {
  step: MacroStep;
  onUpdate: (updated: MacroStep) => void;
  onClose: () => void;
}) {
  function update(patch: Partial<MacroStep>) {
    onUpdate({ ...step, ...patch });
  }

  function updateTarget(patch: Partial<MacroStep['target']>) {
    onUpdate({ ...step, target: { ...step.target!, ...patch } });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-white">Step Editor</span>
        <button onClick={onClose} style={{ color: '#475569', fontSize: '18px', lineHeight: 1 }}>×</button>
      </div>

      <div className="space-y-2">
        <label className="text-[10px] uppercase tracking-wider" style={{ color: '#64748b' }}>Description</label>
        <input
          type="text"
          value={step.description}
          onChange={e => update({ description: e.target.value })}
          className="w-full px-2 py-1.5 rounded text-xs outline-none text-white"
          style={{ background: '#0d0d14', border: '1px solid rgba(255,255,255,0.08)' }}
        />
      </div>

      <div className="space-y-2">
        <label className="text-[10px] uppercase tracking-wider" style={{ color: '#64748b' }}>On Failure</label>
        <select
          value={step.on_failure}
          onChange={e => update({ on_failure: e.target.value as MacroStep['on_failure'] })}
          className="w-full px-2 py-1.5 rounded text-xs outline-none text-white"
          style={{ background: '#0d0d14', border: '1px solid rgba(255,255,255,0.08)' }}
        >
          <option value="pause">pause</option>
          <option value="skip">skip</option>
          <option value="abort">abort</option>
          <option value="fallback">fallback</option>
        </select>
      </div>

      <div className="space-y-2">
        <label className="text-[10px] uppercase tracking-wider" style={{ color: '#64748b' }}>Wait After (ms)</label>
        <input
          type="number"
          min={0}
          step={100}
          value={step.wait_ms ?? 0}
          onChange={e => update({ wait_ms: Number(e.target.value) })}
          className="w-full px-2 py-1.5 rounded text-xs outline-none text-white"
          style={{ background: '#0d0d14', border: '1px solid rgba(255,255,255,0.08)' }}
        />
      </div>

      {step.target && (
        <div className="space-y-2">
          <label className="text-[10px] uppercase tracking-wider" style={{ color: '#64748b' }}>Confidence Threshold</label>
          <input
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={step.target.confidence_threshold ?? 0.8}
            onChange={e => updateTarget({ confidence_threshold: Number(e.target.value) })}
            className="w-full px-2 py-1.5 rounded text-xs outline-none text-white"
            style={{ background: '#0d0d14', border: '1px solid rgba(255,255,255,0.08)' }}
          />
        </div>
      )}

      <pre
        className="text-[9px] p-2 rounded-lg overflow-x-auto font-mono whitespace-pre-wrap mt-2"
        style={{ background: '#0d0d14', color: '#475569', border: '1px solid rgba(255,255,255,0.04)' }}
      >
        {JSON.stringify(step, null, 2)}
      </pre>
    </div>
  );
}

function VariableEditor({
  macro,
  onSave,
}: {
  macro: MacroProgram;
  onSave: (updated: MacroProgram) => void;
}) {
  const [vars, setVars] = useState<Record<string, string>>(macro.variables ?? {});

  function updateVar(key: string, value: string) {
    const updated = { ...vars, [key]: value };
    setVars(updated);
    onSave({ ...macro, variables: updated, updated_at: new Date().toISOString() });
  }

  function addVar() {
    const key = `VAR_${Object.keys(vars).length + 1}`;
    updateVar(key, '');
  }

  return (
    <div
      className="border-t px-6 py-4"
      style={{ borderColor: 'rgba(255,255,255,0.06)', background: '#111120' }}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-white">Variables</span>
        <button
          onClick={addVar}
          className="text-xs px-2 py-1 rounded"
          style={{ background: '#1a1a2e', color: '#64748b' }}
        >
          + Add Variable
        </button>
      </div>
      <div className="space-y-2">
        {Object.entries(vars).map(([key, val]) => (
          <div key={key} className="flex items-center gap-2">
            <span className="text-[10px] font-mono px-2 py-1 rounded shrink-0" style={{ background: '#0d0d14', color: '#93c5fd' }}>
              ${key}
            </span>
            <input
              type="text"
              value={val}
              onChange={e => updateVar(key, e.target.value)}
              onBlur={e => updateVar(key, e.target.value)}
              className="flex-1 px-2 py-1 rounded text-xs outline-none text-white"
              style={{ background: '#0d0d14', border: '1px solid rgba(255,255,255,0.08)' }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
