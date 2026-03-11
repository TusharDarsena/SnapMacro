import { useEffect, useState, useCallback } from 'react';
import ReactFlow, {
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  MarkerType,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { Brain } from 'lucide-react';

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
  weight: number;
}

export default function Memory() {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [stats, setStats] = useState({ edgeCount: 0, nodeCount: 0 });
  const [empty, setEmpty] = useState(false);

  const load = useCallback(async () => {
    if (!window.electronAPI?.getMemoryGraph) return;
    const { nodes: gNodes, edges: gEdges } = await window.electronAPI.getMemoryGraph();
    if (gNodes.length === 0) {
      setEmpty(true);
      return;
    }
    setEmpty(false);
    setStats({ edgeCount: gEdges.length, nodeCount: gNodes.length });

    const rfNodes = gNodes.map((n: MemoryGraphNode, i: number) => ({
      id: n.id,
      position: {
        x: 300 + 250 * Math.cos((2 * Math.PI * i) / gNodes.length),
        y: 300 + 250 * Math.sin((2 * Math.PI * i) / gNodes.length),
      },
      data: { label: n.app_name },
      style: {
        background: '#1a1a2e',
        border: '1px solid #e94560',
        borderRadius: '50%',
        width: 80,
        height: 80,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#e2e8f0',
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
        textAlign: 'center' as const,
      },
    }));

    const maxWeight = Math.max(...gEdges.map((e: MemoryGraphEdge) => e.weight), 1);
    const rfEdges = gEdges.map((e: MemoryGraphEdge) => ({
      id: e.id,
      source: e.from_app,
      target: e.to_app,
      label: e.action,
      labelStyle: { fill: '#94a3b8', fontSize: 9 },
      style: {
        stroke: '#e94560',
        strokeWidth: Math.max(1, Math.min(5, Math.round((e.weight / maxWeight) * 5))),
        opacity: 0.6 + 0.4 * (e.weight / maxWeight),
      },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#e94560' },
      animated: false,
    }));

    setNodes(rfNodes);
    setEdges(rfEdges);
  }, [setNodes, setEdges]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="h-full flex flex-col" style={{ background: '#0d0d14' }}>
      <div className="px-8 py-6 border-b flex items-center justify-between" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
        <div>
          <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
            <Brain size={22} color="#e94560" />
            Workflow Memory
          </h1>
          <p className="text-sm mt-1" style={{ color: '#64748b' }}>
            App transitions learned from macro executions
          </p>
        </div>
        {!empty && (
          <div className="flex items-center gap-6 text-xs" style={{ color: '#64748b' }}>
            <span><span className="text-white font-mono">{stats.nodeCount}</span> apps</span>
            <span><span className="text-white font-mono">{stats.edgeCount}</span> transitions</span>
          </div>
        )}
      </div>

      <div className="flex-1">
        {empty ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center" style={{ color: '#64748b' }}>
              <Brain size={48} className="mx-auto mb-4 opacity-20" />
              <p className="text-lg font-medium text-white mb-2">No workflow memory yet</p>
              <p className="text-sm">Run some macros to build the memory graph</p>
            </div>
          </div>
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            fitView
            fitViewOptions={{ padding: 0.3 }}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="rgba(255,255,255,0.03)" gap={24} />
            <Controls style={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,0.06)' }} />
          </ReactFlow>
        )}
      </div>
    </div>
  );
}
