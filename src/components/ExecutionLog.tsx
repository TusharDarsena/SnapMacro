import type { ExecutionLogEntry } from '../types/macro';
import { CheckCircle, XCircle, SkipForward, Clock, AlertTriangle } from 'lucide-react';
import clsx from 'clsx';

interface Props {
  log: ExecutionLogEntry[];
  totalDurationMs?: number | null;
  status?: string;
}

export default function ExecutionLog({ log, totalDurationMs, status }: Props) {
  if (log.length === 0) return null;

  return (
    <div className="space-y-2">
      {totalDurationMs != null && (
        <div className="flex items-center justify-between text-xs mb-3">
          <span style={{ color: '#64748b' }}>Execution {status}</span>
          <span className="font-mono" style={{ color: '#00b894' }}>{totalDurationMs}ms total</span>
        </div>
      )}
      {log.map((entry, i) => (
        <LogEntry key={entry.step_id + i} entry={entry} />
      ))}
    </div>
  );
}

function LogEntry({ entry }: { entry: ExecutionLogEntry }) {
  const statusIcon = {
    success: <CheckCircle size={13} color="#00b894" />,
    failed: <XCircle size={13} color="#e17055" />,
    skipped: <SkipForward size={13} color="#fdcb6e" />,
    waiting_user: <AlertTriangle size={13} color="#fdcb6e" />,
  }[entry.status];

  return (
    <div
      className={clsx(
        'flex items-start gap-3 px-3 py-2.5 rounded-lg text-xs transition-all',
        entry.status === 'success' && 'border',
        entry.status === 'failed' && 'border',
        entry.status === 'skipped' && 'border',
      )}
      style={{
        background: entry.status === 'success' ? 'rgba(0,184,148,0.06)' :
          entry.status === 'failed' ? 'rgba(225,112,85,0.08)' :
            'rgba(255,255,255,0.03)',
        borderColor: entry.status === 'success' ? 'rgba(0,184,148,0.15)' :
          entry.status === 'failed' ? 'rgba(225,112,85,0.2)' :
            'rgba(255,255,255,0.05)',
      }}
    >
      <span className="mt-0.5 shrink-0">{statusIcon}</span>
      <div className="flex-1 min-w-0">
        <p className="text-white">{entry.step_description}</p>
        {entry.error && (
          <p className="mt-1 font-mono" style={{ color: '#e17055' }}>{entry.error}</p>
        )}
        <div className="flex items-center gap-3 mt-1" style={{ color: '#475569' }}>
          <span className="flex items-center gap-1"><Clock size={10} />{entry.duration_ms}ms</span>
          <span className="px-1.5 py-0.5 rounded" style={{ background: 'rgba(255,255,255,0.05)', fontSize: '10px' }}>
            {entry.strategy_used.replace(/_/g, ' ')}
          </span>
        </div>
      </div>
    </div>
  );
}
