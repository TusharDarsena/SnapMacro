import { memo } from 'react';
import { Handle, Position } from 'reactflow';
import type { MacroStep } from '../types/macro';
import clsx from 'clsx';

interface MacroNodeData {
  step: MacroStep;
  stepIndex: number;
  executionStatus?: 'success' | 'failed' | 'running' | 'pending' | 'step_through';
}

const ACTION_COLORS: Record<string, { bg: string; border: string; text: string; icon: string }> = {
  click: { bg: '#0f3460', border: '#1d4ed8', text: '#93c5fd', icon: '🖱' },
  type: { bg: '#065f46', border: '#059669', text: '#6ee7b7', icon: '⌨' },
  key: { bg: '#4c1d95', border: '#7c3aed', text: '#c4b5fd', icon: '⌥' },
  focus_app: { bg: '#78350f', border: '#d97706', text: '#fde68a', icon: '🪟' },
  wait_element: { bg: '#7c2d12', border: '#ea580c', text: '#fed7aa', icon: '⏳' },
  wait_condition: { bg: '#7c2d12', border: '#ea580c', text: '#fed7aa', icon: '⏱' },
  screenshot_verify: { bg: '#701a75', border: '#a21caf', text: '#f0abfc', icon: '📷' },
  open_url: { bg: '#0e4429', border: '#16a34a', text: '#86efac', icon: '🌐' },
  run_script: { bg: '#1e293b', border: '#475569', text: '#94a3b8', icon: '📜' },
};

const STATUS_COLORS: Record<string, { ring: string; glow: string }> = {
  success: { ring: '#00b894', glow: 'rgba(0,184,148,0.2)' },
  failed: { ring: '#e17055', glow: 'rgba(225,112,85,0.2)' },
  running: { ring: '#e94560', glow: 'rgba(233,69,96,0.2)' },
  pending: { ring: 'transparent', glow: 'transparent' },
  step_through: { ring: '#3b82f6', glow: 'rgba(59,130,246,0.3)' },
};

export default memo(function MacroNode({ data }: { data: MacroNodeData }) {
  const { step, stepIndex, executionStatus = 'pending' } = data;
  const colors = ACTION_COLORS[step.action] ?? ACTION_COLORS.run_script;
  const statusColor = STATUS_COLORS[executionStatus] ?? STATUS_COLORS.pending;

  return (
    <div
      className="rounded-xl text-xs min-w-[200px] max-w-[260px]"
      style={{
        background: colors.bg,
        border: `1px solid ${executionStatus !== 'pending' ? statusColor.ring : colors.border}`,
        boxShadow: executionStatus !== 'pending' ? `0 0 12px ${statusColor.glow}` : 'none',
        fontFamily: 'JetBrains Mono, monospace',
      }}
    >
      <Handle type="target" position={Position.Top} style={{ background: colors.border }} />

      <div className="px-3 py-2.5">
        {/* Header row */}
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-sm">{colors.icon}</span>
            <span className="font-semibold uppercase tracking-wider text-[10px]" style={{ color: colors.text }}>
              {step.action}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {step.target?.app_name && (
              <span
                className="px-1.5 py-0.5 rounded text-[9px] font-semibold"
                style={{ background: 'rgba(255,255,255,0.1)', color: colors.text }}
              >
                {step.target.app_name}
              </span>
            )}
            <span className="font-mono text-[10px] opacity-50" style={{ color: colors.text }}>
              #{stepIndex + 1}
            </span>
          </div>
        </div>

        {/* Description */}
        <p className="text-[11px] leading-relaxed" style={{ color: '#e2e8f0' }}>
          {step.description}
        </p>

        {/* Confidence + on_failure */}
        <div className="flex items-center justify-between mt-2 pt-2" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          {step.target?.confidence_threshold != null && (
            <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.4)' }}>
              conf: {step.target.confidence_threshold.toFixed(2)}
            </span>
          )}
          <span
            className={clsx('text-[10px] px-1.5 py-0.5 rounded ml-auto')}
            style={{
              background: 'rgba(255,255,255,0.08)',
              color: step.on_failure === 'abort' ? '#fca5a5'
                : step.on_failure === 'pause' ? '#fde68a'
                  : 'rgba(255,255,255,0.4)',
            }}
          >
            on_fail: {step.on_failure}
          </span>
        </div>

        {/* Execution status indicator */}
        {executionStatus !== 'pending' && (
          <div
            className="mt-2 flex items-center gap-1.5 text-[10px]"
            style={{ color: statusColor.ring }}
          >
            <span className={clsx('w-1.5 h-1.5 rounded-full', executionStatus === 'running' && 'pulse-red')}
              style={{ background: statusColor.ring }} />
            {executionStatus}
          </div>
        )}
      </div>

      <Handle type="source" position={Position.Bottom} style={{ background: colors.border }} />
    </div>
  );
});
