import { useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LayoutDashboard, Video, GitBranch, BarChart3, Zap, AlertCircle, Brain } from 'lucide-react';
import clsx from 'clsx';
import Dashboard from './pages/Dashboard';
import Recorder from './pages/Recorder';
import Editor from './pages/Editor';
import Benchmark from './pages/Benchmark';
import Memory from './pages/Memory';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 5000 } },
});

type Page = 'dashboard' | 'recorder' | 'editor' | 'benchmark' | 'memory';

interface NavItem {
  id: Page;
  label: string;
  icon: React.ReactNode;
}

const navItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
  { id: 'recorder', label: 'Recorder', icon: <Video size={18} /> },
  { id: 'editor', label: 'Editor', icon: <GitBranch size={18} /> },
  { id: 'benchmark', label: 'Benchmark', icon: <BarChart3 size={18} /> },
  { id: 'memory', label: 'Memory', icon: <Brain size={18} /> },
];

export default function App() {
  const [page, setPage] = useState<Page>('dashboard');
  const [editorMacroId, setEditorMacroId] = useState<string | null>(null);
  const [engineStatus, setEngineStatus] = useState<'connecting' | 'ready' | 'crashed'>('connecting');

  // Listen for engine events
  useEffect(() => {
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.onEngineReady(() => setEngineStatus('ready'));
      window.electronAPI.onEngineCrashed(() => setEngineStatus('crashed'));
    }
  }, []);

  function openEditor(id: string) {
    setEditorMacroId(id);
    setPage('editor');
  }

  return (
    <QueryClientProvider client={queryClient}>
      <div className="flex h-screen w-screen overflow-hidden" style={{ background: '#0d0d14' }}>
        {/* Sidebar */}
        <aside
          className="flex flex-col shrink-0 w-56 h-full border-r"
          style={{ background: '#111120', borderColor: 'rgba(255,255,255,0.06)' }}
        >
          {/* Logo */}
          <div className="flex items-center gap-2 px-5 py-5 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
            <Zap size={22} color="#e94560" fill="#e94560" />
            <span className="font-semibold text-base tracking-tight text-white">SnapMacro</span>
            <span className="text-xs px-1.5 py-0.5 rounded font-mono" style={{ background: '#e94560', color: '#fff' }}>3.0</span>
          </div>

          {/* Nav */}
          <nav className="flex-1 px-3 py-4 flex flex-col gap-1">
            {navItems.map(item => (
              <button
                key={item.id}
                onClick={() => setPage(item.id)}
                className={clsx(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all w-full text-left',
                  page === item.id
                    ? 'text-white'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                )}
                style={page === item.id ? { background: 'rgba(233,69,96,0.15)', color: '#e94560' } : {}}
              >
                <span style={page === item.id ? { color: '#e94560' } : {}}>{item.icon}</span>
                {item.label}
              </button>
            ))}
          </nav>

          {/* Engine status */}
          <div className="px-4 py-4 border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
            <div className="flex items-center gap-2 text-xs">
              {engineStatus === 'ready' && (
                <>
                  <span className="w-2 h-2 rounded-full bg-green-400 inline-block" />
                  <span className="text-green-400">Engine ready</span>
                </>
              )}
              {engineStatus === 'connecting' && (
                <>
                  <span className="w-2 h-2 rounded-full bg-yellow-400 inline-block pulse-red" />
                  <span className="text-yellow-400">Connecting…</span>
                </>
              )}
              {engineStatus === 'crashed' && (
                <>
                  <AlertCircle size={12} color="#e94560" />
                  <span style={{ color: '#e94560' }}>Engine crashed</span>
                </>
              )}
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-hidden">
          {page === 'dashboard' && <Dashboard onOpenEditor={openEditor} />}
          {page === 'recorder' && <Recorder onOpenEditor={openEditor} />}
          {page === 'editor' && <Editor macroId={editorMacroId} />}
          {page === 'benchmark' && <Benchmark />}
          {page === 'memory' && <Memory />}
        </main>
      </div>
    </QueryClientProvider>
  );
}
