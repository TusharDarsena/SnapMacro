import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Play, Trash2, Clock, CheckCircle, XCircle, TrendingUp, Layers, Search, Upload, X } from 'lucide-react';
import clsx from 'clsx';

interface Props {
  onOpenEditor: (id: string) => void;
}

export default function Dashboard({ onOpenEditor }: Props) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState<string | null>(null);

  const { data: macros = [], isLoading } = useQuery({
    queryKey: ['macros'],
    queryFn: () => window.electronAPI?.listMacros() ?? Promise.resolve([]),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => window.electronAPI.deleteMacro(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['macros'] }),
  });

  async function importMacro() {
    try {
      const macro = await window.electronAPI.importMacro();
      if (!macro) return;
      await window.electronAPI.saveMacro(macro);
      qc.invalidateQueries({ queryKey: ['macros'] });
    } catch (e) {
      console.error('Import failed:', e);
    }
  }

  const filtered = macros.filter(m => {
    const q = search.toLowerCase();
    const matchesSearch = !search ||
      m.name.toLowerCase().includes(q) ||
      (m.description ?? '').toLowerCase().includes(q) ||
      (m.tags ?? []).some((t: string) => t.toLowerCase().includes(q));
    const matchesTag = !tagFilter || (m.tags ?? []).includes(tagFilter);
    return matchesSearch && matchesTag;
  });

  const stats = {
    total: macros.length,
    totalRuns: macros.reduce((s, m) => s + (m.execution_stats?.run_count ?? 0), 0),
    avgSuccess: macros.length
      ? Math.round(macros.reduce((s, m) => s + (m.execution_stats?.success_rate ?? 0), 0) / macros.length * 100)
      : 0,
  };

  const isFiltered = search || tagFilter;

  return (
    <div className="h-full overflow-y-auto p-8" style={{ background: '#0d0d14' }}>
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-white">Dashboard</h1>
          <p className="text-sm mt-1" style={{ color: '#64748b' }}>Your compiled automation programs</p>
        </div>
        <button
          onClick={importMacro}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium"
          style={{ background: '#1a1a2e', color: '#64748b', border: '1px solid rgba(255,255,255,0.08)' }}
        >
          <Upload size={14} />
          Import
        </button>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: 'Total Macros', value: stats.total, icon: <Layers size={16} />, color: '#0f3460' },
          { label: 'Total Runs', value: stats.totalRuns, icon: <Play size={16} />, color: '#0f3460' },
          { label: 'Avg Success Rate', value: `${stats.avgSuccess}%`, icon: <TrendingUp size={16} />, color: '#0f3460' },
        ].map(s => (
          <div
            key={s.label}
            className="rounded-xl px-5 py-4 border flex items-center gap-4"
            style={{ background: '#1a1a2e', borderColor: 'rgba(255,255,255,0.05)' }}
          >
            <div className="p-2 rounded-lg" style={{ background: s.color }}>
              <span style={{ color: '#93c5fd' }}>{s.icon}</span>
            </div>
            <div>
              <p className="text-2xl font-bold text-white font-mono">{s.value}</p>
              <p className="text-xs" style={{ color: '#64748b' }}>{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="flex items-center gap-3 mb-4">
        <div className="flex-1 relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: '#475569' }} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search macros by name, description, or tag…"
            className="w-full pl-9 pr-3 py-2 rounded-lg text-sm outline-none text-white"
            style={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,0.06)' }}
          />
        </div>
        {isFiltered && (
          <button
            onClick={() => { setSearch(''); setTagFilter(null); }}
            className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg"
            style={{ background: '#1a1a2e', color: '#64748b' }}
          >
            <X size={12} />
            Clear ({filtered.length} of {macros.length})
          </button>
        )}
      </div>

      {/* Tag filter chips */}
      {tagFilter && (
        <div className="flex flex-wrap gap-2 mb-4">
          <span
            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-full cursor-pointer"
            style={{ background: 'rgba(233,69,96,0.2)', color: '#e94560', border: '1px solid rgba(233,69,96,0.3)' }}
            onClick={() => setTagFilter(null)}
          >
            #{tagFilter} <X size={10} />
          </span>
        </div>
      )}

      {/* Macro list */}
      {isLoading ? (
        <div className="text-center py-16" style={{ color: '#64748b' }}>Loading macros…</div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-2xl border p-16 text-center"
          style={{ background: '#1a1a2e', borderColor: 'rgba(255,255,255,0.05)', borderStyle: 'dashed' }}
        >
          <Layers size={40} className="mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium text-white mb-2">
            {macros.length === 0 ? 'No macros yet' : 'No macros match your search'}
          </p>
          <p className="text-sm" style={{ color: '#64748b' }}>
            {macros.length === 0 ? 'Go to Recorder to capture your first workflow' : 'Try a different search term'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map(macro => (
            <MacroCard
              key={macro.id}
              macro={macro}
              onOpen={() => onOpenEditor(macro.id)}
              onDelete={() => deleteMutation.mutate(macro.id)}
              onTagClick={(t) => setTagFilter(t)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function MacroCard({
  macro,
  onOpen,
  onDelete,
  onTagClick,
}: {
  macro: MacroListItem;
  onOpen: () => void;
  onDelete: () => void;
  onTagClick: (tag: string) => void;
}) {
  const sr = macro.execution_stats?.success_rate ?? 0;
  const srPct = Math.round(sr * 100);

  return (
    <div
      className="rounded-xl border p-5 flex items-center gap-5 group hover:border-opacity-20 transition-all"
      style={{ background: '#1a1a2e', borderColor: 'rgba(255,255,255,0.06)' }}
    >
      {/* Icon */}
      <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'rgba(233,69,96,0.12)' }}>
        <Layers size={18} color="#e94560" />
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <h3 className="font-medium text-white text-sm truncate">{macro.name}</h3>
          <span className="text-xs px-2 py-0.5 rounded font-mono shrink-0" style={{ background: '#0f3460', color: '#93c5fd' }}>
            {macro.step_count ?? 0} steps
          </span>
        </div>
        <p className="text-xs truncate mb-2" style={{ color: '#64748b' }}>{macro.description || 'No description'}</p>
        {(macro.tags ?? []).length > 0 && (
          <div className="flex flex-wrap gap-1">
            {(macro.tags ?? []).map((tag: string) => (
              <span
                key={tag}
                onClick={() => onTagClick(tag)}
                className="text-[10px] px-1.5 py-0.5 rounded-full cursor-pointer"
                style={{ background: 'rgba(255,255,255,0.06)', color: '#94a3b8' }}
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="flex items-center gap-6 shrink-0 text-xs" style={{ color: '#64748b' }}>
        <div className="flex items-center gap-1.5">
          <Clock size={12} />
          <span>{macro.execution_stats?.last_run ? new Date(macro.execution_stats.last_run).toLocaleDateString() : 'Never run'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {srPct >= 80 ? <CheckCircle size={12} color="#00b894" /> : srPct > 0 ? <XCircle size={12} color="#e17055" /> : null}
          <span className={clsx(srPct >= 80 ? 'text-green-400' : srPct > 0 ? 'text-red-400' : '')}>
            {macro.execution_stats?.run_count ?? 0} runs
            {(macro.execution_stats?.run_count ?? 0) > 0 ? ` · ${srPct}%` : ''}
          </span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpen}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
          style={{ background: 'rgba(233,69,96,0.15)', color: '#e94560' }}
        >
          <Play size={12} />
          Open
        </button>
        <button
          onClick={onDelete}
          className="p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
          style={{ color: '#64748b' }}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
