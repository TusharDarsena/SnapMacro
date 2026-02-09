# SnapMacro Phase 2: Enhanced App Build Guide

## Phase 2 Vision (8 Weeks)
**"Workflows → Editing → Intelligence"**

Build on Phase 1's foundation to add:
1. **Cross-app workflows** (macro steps span multiple apps)
2. **Visual macro editor** (flowchart with conditionals & loops)
3. **Smart preferences** (system learns from corrections, suggests improvements)
4. **Advanced analytics** (drift detection, failure patterns)

**Phase 2 focuses on practical enhancements, NOT research-grade RLHF or marketplace complexity.**

---

## What Phase 2 Does NOT Include

❌ Full RLHF training pipeline (too complex)
❌ Community marketplace (tedious, needs infrastructure)
❌ Cross-platform portability (Windows → Mac → Linux; save for Phase 3)
❌ Voice input beyond simple triggers (too time-consuming)
❌ Accessibility features (eye tracking, foot pedals; save for Phase 3)
❌ Advanced gesture recognition (overkill for MVP)
❌ Live preview with UI simulation (nice-to-have; skip)
❌ Multi-device cloud sync (infrastructure overhead)

---

## Architecture: Phase 2 Extended

```
SnapMacro Phase 2/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── [Phase 1 components]
│   │   │   ├── MacroEditor.tsx              # NEW: Flowchart editor
│   │   │   ├── EditorCanvas.tsx             # NEW: Drag-drop nodes
│   │   │   ├── ConditionalNode.tsx          # NEW: If-else logic
│   │   │   ├── LoopNode.tsx                 # NEW: While/repeat
│   │   │   ├── AdvancedAnalytics.tsx        # NEW: Drift, patterns
│   │   │   └── PreferenceSuggestions.tsx    # NEW: AI hints
│   │   └── ...
│   └── package.json
├── backend/
│   ├── src/
│   │   ├── [Phase 1 files]
│   │   ├── state-manager.ts                 # NEW: Cross-app state
│   │   ├── macro-compiler.ts                # NEW: Parse flowchart → actions
│   │   ├── drift-detector.ts                # NEW: Alert on UI changes
│   │   ├── preference-learner.ts            # NEW: Simple learning
│   │   └── ...
│   └── package.json
├── vision/
│   ├── src/
│   │   ├── [Phase 1 files]
│   │   ├── preference_memory.py             # NEW: Store user choices
│   │   └── drift_analyzer.py                # NEW: Detect UI changes
│   └── requirements.txt
├── data/
│   └── ... (expanded DB schema)
└── README.md
```

---

## Phase 2 Phases (Week-by-Week)

### Phase 2.0: Extended Database Schema (Week 1)

**Deliverable:** Add tables for workflows, preferences, drift alerts.

**schema_phase2.sql:**
```sql
-- Extend existing schema

-- Store workflow state (variables, clipboard, etc.)
CREATE TABLE IF NOT EXISTS workflow_context (
  id TEXT PRIMARY KEY,
  macro_run_id TEXT,
  variable_name TEXT,
  variable_value TEXT,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (macro_run_id) REFERENCES macro_runs(id)
);

-- Track user preferences from corrections
CREATE TABLE IF NOT EXISTS element_preferences (
  id TEXT PRIMARY KEY,
  scenario_hash TEXT,  -- Hash of screenshot + target spec
  preferred_element JSON,
  user_confidence REAL,  -- 0.0 to 1.0
  correction_count INT DEFAULT 1,
  last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(scenario_hash)
);

-- Detect drift (UI changes)
CREATE TABLE IF NOT EXISTS macro_drift_alerts (
  id TEXT PRIMARY KEY,
  macro_id TEXT,
  alert_type TEXT,  -- 'element_not_found', 'element_moved', 'button_disabled'
  detected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_occurrence TIMESTAMP,
  occurrence_count INT DEFAULT 1,
  screenshot_path TEXT,
  FOREIGN KEY (macro_id) REFERENCES macros(id)
);

-- Store macro flowchart structure (for editor)
CREATE TABLE IF NOT EXISTS macro_flowchart (
  id TEXT PRIMARY KEY,
  macro_id TEXT,
  flowchart_json TEXT,  -- JSON of nodes and edges
  version INT DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (macro_id) REFERENCES macros(id)
);

-- Simple preference history
CREATE TABLE IF NOT EXISTS preference_history (
  id TEXT PRIMARY KEY,
  macro_id TEXT,
  correction_id TEXT,
  preference_type TEXT,  -- 'element_selection', 'wait_time', etc.
  preference_value JSON,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (macro_id) REFERENCES macros(id),
  FOREIGN KEY (correction_id) REFERENCES corrections(id)
);
```

---

### Phase 2.1: State Manager for Cross-App Workflows (Week 2)

**Deliverable:** Track variables, clipboard, and app state across multiple applications.

**Backend (state-manager.ts):**
```typescript
export class WorkflowState {
  private state = {
    variables: {} as Record<string, any>,
    clipboard: '',
    currentApp: '',
    windowFocusOrder: [] as string[],
    lastScreenshot: '',
    executionContext: {} as Record<string, any>
  };

  // Get/set variables
  setVariable(name: string, value: any) {
    this.state.variables[name] = value;
    console.log(`[State] Set ${name} = ${value}`);
  }

  getVariable(name: string): any {
    return this.state.variables[name];
  }

  // Clipboard operations
  async setClipboard(text: string) {
    this.state.clipboard = text;
    // Also set system clipboard using robotjs or native
    // await systemClipboard.writeText(text);
  }

  async getClipboard(): Promise<string> {
    // Read from system clipboard
    // return await systemClipboard.readText();
    return this.state.clipboard;
  }

  // App context
  setCurrentApp(appName: string) {
    if (this.state.currentApp !== appName) {
      this.state.windowFocusOrder.push(appName);
      this.state.currentApp = appName;
    }
  }

  getCurrentApp(): string {
    return this.state.currentApp;
  }

  // Switch app (bring to foreground)
  async switchToApp(appName: string) {
    console.log(`[State] Switching to ${appName}`);
    // Use robotjs + keyboard shortcut (Alt+Tab) or window manager APIs
    // For now, use keyboard shortcut
    robotjs.keyTap('tab', ['alt']);
    await sleep(500); // Wait for app to come to focus
    this.setCurrentApp(appName);
  }

  // Serialize for logging
  serialize() {
    return JSON.stringify(this.state);
  }
}
```

**Backend (executor.ts - updated for Phase 2):**
```typescript
import { WorkflowState } from './state-manager';

export async function playMacro(macroId: string) {
  const macro = await loadMacroFromDB(macroId);
  const actions = macro.actions;
  const state = new WorkflowState();

  let success = true;
  let failedAtStep = -1;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];

    try {
      if (action.action === 'click') {
        await executeClick(action.target, state);
      } else if (action.action === 'type') {
        // Interpolate variables: {{ variableName }}
        const text = interpolateVariables(action.parameters.text, state);
        await executeType(text, state);
      } else if (action.action === 'wait') {
        await executeWait(action.condition, state);
      } else if (action.action === 'switch_app') {
        await state.switchToApp(action.parameters.app_name);
      } else if (action.action === 'set_variable') {
        state.setVariable(action.parameters.var_name, action.parameters.value);
      } else if (action.action === 'copy_to_clipboard') {
        const text = interpolateVariables(action.parameters.text, state);
        await state.setClipboard(text);
      } else if (action.action === 'extract_text') {
        // From current screen, extract text and store in variable
        const extractedText = await extractTextFromScreen(action.parameters.region);
        state.setVariable(action.parameters.var_name, extractedText);
      }

      // Update app context
      const currentApp = await detectCurrentApp();
      state.setCurrentApp(currentApp);

      await sleep(200);
    } catch (error) {
      console.error(`Failed at step ${i}:`, error);
      success = false;
      failedAtStep = i;
      break;
    }
  }

  // Log final state
  await logMacroRun({
    macro_id: macroId,
    success,
    failed_at_step: failedAtStep,
    final_state: state.serialize(),
    execution_time_ms: Date.now()
  });

  return { success, failedAtStep };
}

function interpolateVariables(text: string, state: WorkflowState): string {
  // Replace {{ varName }} with state value
  return text.replace(/\{\{(\w+)\}\}/g, (match, varName) => {
    return String(state.getVariable(varName) || '');
  });
}
```

**Example: Cross-App Macro**
```json
[
  { "action": "click", "target": { "text": "Export", "app": "Excel" } },
  { "action": "wait", "condition": { "type": "element_contains_text", "text": "Downloaded" } },
  { "action": "set_variable", "parameters": { "var_name": "export_file", "value": "report.csv" } },
  { "action": "switch_app", "parameters": { "app_name": "Gmail" } },
  { "action": "click", "target": { "text": "Compose" } },
  { "action": "type", "parameters": { "text": "{{ export_file }}" } },
  { "action": "click", "target": { "text": "Send" } }
]
```

---

### Phase 2.2: Simple Macro Editor - Flowchart UI (Weeks 3–4)

**Deliverable:** Drag-drop visual editor for creating macros without code.

**Frontend (MacroEditor.tsx):**
```typescript
import ReactFlow, { 
  Node, 
  Edge, 
  addEdge,
  MiniMap,
  Controls,
  useNodesState,
  useEdgesState
} from 'reactflow';
import { ActionNode, ConditionNode, LoopNode } from './EditorNodes';

export const MacroEditor = ({ macroId }) => {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  const onConnect = (connection) => setEdges((eds) => addEdge(connection, eds));

  const handleAddNode = (nodeType: string) => {
    const newNode = {
      id: `node-${Date.now()}`,
      data: { label: `New ${nodeType}` },
      position: { x: 250, y: 25 }
    };
    setNodes((nds) => [...nds, newNode]);
  };

  const handleSave = async () => {
    // Compile flowchart to action list
    const actions = compileFlowchart(nodes, edges);
    await window.electron.invoke('macro:save-flowchart', { macroId, actions, flowchart_json: JSON.stringify({ nodes, edges }) });
    alert('Macro saved!');
  };

  return (
    <div className="flex h-screen">
      {/* Sidebar */}
      <div className="w-64 bg-gray-100 p-4 border-r">
        <h2 className="text-lg font-bold mb-4">Nodes</h2>
        <div className="space-y-2">
          <button onClick={() => handleAddNode('Action')} className="w-full px-3 py-2 bg-blue-500 text-white rounded text-sm">+ Action</button>
          <button onClick={() => handleAddNode('Condition')} className="w-full px-3 py-2 bg-green-500 text-white rounded text-sm">+ If/Else</button>
          <button onClick={() => handleAddNode('Loop')} className="w-full px-3 py-2 bg-orange-500 text-white rounded text-sm">+ Loop</button>
          <button onClick={() => handleAddNode('Switch')} className="w-full px-3 py-2 bg-purple-500 text-white rounded text-sm">+ Switch App</button>
          <button onClick={() => handleAddNode('Variable')} className="w-full px-3 py-2 bg-pink-500 text-white rounded text-sm">+ Set Variable</button>
        </div>

        <hr className="my-6" />

        <div className="space-y-2">
          <button onClick={handleSave} className="w-full px-3 py-2 bg-green-600 text-white rounded font-semibold">Save Macro</button>
          <button onClick={() => window.history.back()} className="w-full px-3 py-2 bg-gray-500 text-white rounded">Cancel</button>
        </div>
      </div>

      {/* Canvas */}
      <div className="flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={{ action: ActionNode, condition: ConditionNode, loop: LoopNode }}
        >
          <MiniMap />
          <Controls />
        </ReactFlow>
      </div>
    </div>
  );
};
```

**Frontend (EditorNodes.tsx):**
```typescript
import { Handle, Position } from 'reactflow';

// Action Node: Click, Type, Wait, etc.
export const ActionNode = ({ data, selected }) => {
  return (
    <div className={`px-4 py-2 shadow-lg rounded border-2 ${selected ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-white'}`}>
      <div className="font-semibold text-sm">{data.label}</div>
      <div className="text-xs text-gray-600 mt-1">
        {data.actionType || 'Action'}
      </div>
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
};

// Condition Node: If/Else
export const ConditionNode = ({ data, selected }) => {
  return (
    <div className={`px-4 py-2 shadow-lg rounded border-2 ${selected ? 'border-green-500 bg-green-50' : 'border-gray-300 bg-white'}`}>
      <div className="font-semibold text-sm">If</div>
      <div className="text-xs text-gray-600 mt-1">{data.condition || 'condition'}</div>
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Left} id="true" />
      <Handle type="source" position={Position.Right} id="false" />
    </div>
  );
};

// Loop Node: Repeat/While
export const LoopNode = ({ data, selected }) => {
  return (
    <div className={`px-4 py-2 shadow-lg rounded border-2 ${selected ? 'border-orange-500 bg-orange-50' : 'border-gray-300 bg-white'}`}>
      <div className="font-semibold text-sm">Loop</div>
      <div className="text-xs text-gray-600 mt-1">{data.loopType || 'repeat'}</div>
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
};
```

**Backend (macro-compiler.ts):**
```typescript
// Convert flowchart (nodes + edges) to flat action list
export function compileFlowchart(nodes: any[], edges: any[]): any[] {
  // Simple topological sort + compilation
  const actions: any[] = [];
  const visited = new Set();

  function traverse(nodeId: string) {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);

    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;

    // Convert node to action
    if (node.type === 'action') {
      actions.push({
        action: node.data.actionType || 'click',
        target: node.data.target || {},
        parameters: node.data.parameters || {}
      });
    } else if (node.type === 'condition') {
      actions.push({
        action: 'condition',
        condition: node.data.condition || {},
        thenNodeId: edges.find((e) => e.source === nodeId && e.sourceHandle === 'true')?.target,
        elseNodeId: edges.find((e) => e.source === nodeId && e.sourceHandle === 'false')?.target
      });
    } else if (node.type === 'loop') {
      actions.push({
        action: 'loop',
        loopType: node.data.loopType || 'repeat',
        condition: node.data.condition || {},
        bodyNodeId: edges.find((e) => e.source === nodeId)?.target
      });
    }

    // Traverse children
    edges
      .filter((e) => e.source === nodeId)
      .forEach((e) => traverse(e.target));
  }

  // Start from entry node (first node with no incoming edges)
  const entryNode = nodes.find((n) => !edges.some((e) => e.target === n.id));
  if (entryNode) traverse(entryNode.id);

  return actions;
}
```

**Backend (ipc-handlers.ts - new):**
```typescript
ipcMain.handle('macro:save-flowchart', async (event, { macroId, actions, flowchart_json }) => {
  const db = await sqlite3.open('data/snapmacro.db');

  // Update macro with compiled actions
  await db.run('UPDATE macros SET actions = ? WHERE id = ?', [JSON.stringify(actions), macroId]);

  // Save flowchart for editing
  await db.run(
    'INSERT OR REPLACE INTO macro_flowchart (id, macro_id, flowchart_json) VALUES (?, ?, ?)',
    [`flowchart_${macroId}`, macroId, flowchart_json]
  );

  return { success: true };
});
```

---

### Phase 2.3: Conditional Logic & Loops (Week 4)

**Deliverable:** Macros can branch (if/else) and repeat (while/for).

**Backend (executor.ts - updated):**
```typescript
export async function playMacroWithLogic(macroId: string) {
  const macro = await loadMacroFromDB(macroId);
  const actions = macro.actions;
  const state = new WorkflowState();

  let success = true;
  let failedAtStep = -1;
  let i = 0;

  while (i < actions.length) {
    const action = actions[i];

    try {
      if (action.action === 'condition') {
        // Evaluate condition
        const conditionMet = await evaluateCondition(action.condition, state);
        
        if (conditionMet) {
          // Jump to then branch
          i = findNodeIndex(actions, action.thenNodeId);
        } else {
          // Jump to else branch
          i = findNodeIndex(actions, action.elseNodeId);
        }
        continue;
      } else if (action.action === 'loop') {
        // Execute body repeatedly
        let loopCount = 0;
        const maxLoops = action.maxIterations || 100; // Safety limit

        while (loopCount < maxLoops) {
          const conditionMet = await evaluateCondition(action.condition, state);
          if (!conditionMet) break;

          // Execute loop body
          const bodyIndex = findNodeIndex(actions, action.bodyNodeId);
          if (bodyIndex > -1) {
            await executeAction(actions[bodyIndex], state);
          }

          loopCount++;
          await sleep(100);
        }

        // Move to next action after loop
        i++;
        continue;
      } else {
        // Normal action
        await executeAction(action, state);
      }

      await sleep(200);
      i++;
    } catch (error) {
      console.error(`Failed at step ${i}:`, error);
      success = false;
      failedAtStep = i;
      break;
    }
  }

  return { success, failedAtStep };
}

async function evaluateCondition(condition: any, state: WorkflowState): Promise<boolean> {
  if (condition.type === 'element_exists') {
    // Check if element is on screen
    return await elementExists(condition.target);
  } else if (condition.type === 'variable_equals') {
    // Check variable value
    return state.getVariable(condition.var_name) === condition.expected_value;
  } else if (condition.type === 'text_on_screen') {
    // Check if text appears anywhere
    return await textOnScreen(condition.text);
  }
  return false;
}
```

**Example: Conditional Macro**
```json
[
  { "action": "click", "target": { "text": "Download" } },
  {
    "action": "condition",
    "condition": { "type": "element_exists", "target": { "text": "Downloaded successfully" } },
    "thenNodeId": "node_3",
    "elseNodeId": "node_5"
  },
  { "action": "click", "target": { "text": "Continue" } },
  { "action": "type", "parameters": { "text": "Success" } }
]
```

---

### Phase 2.4: Simple Preference Learning (Week 5)

**Deliverable:** System learns which elements user prefers; suggests future corrections.

**Backend (preference-learner.ts):**
```typescript
export class PreferenceLearner {
  async recordPreference(macroId: string, correctionData: any) {
    const db = await sqlite3.open('data/snapmacro.db');

    // Hash the scenario (screenshot + target spec)
    const scenarioHash = hashScenario(correctionData.failed_target, correctionData.screenshot);

    // Check if we've seen this scenario before
    const existing = await db.get(
      'SELECT * FROM element_preferences WHERE scenario_hash = ?',
      [scenarioHash]
    );

    if (existing) {
      // Increase confidence + correction count
      await db.run(
        'UPDATE element_preferences SET correction_count = correction_count + 1, user_confidence = user_confidence + 0.1, last_updated = CURRENT_TIMESTAMP WHERE scenario_hash = ?',
        [scenarioHash]
      );
    } else {
      // Store new preference
      await db.run(
        'INSERT INTO element_preferences (id, scenario_hash, preferred_element, user_confidence) VALUES (?, ?, ?, ?)',
        [uuid(), scenarioHash, JSON.stringify(correctionData.user_selection), 0.6]
      );
    }
  }

  async getPreferredElement(targetSpec: any, screenshot: string) {
    const db = await sqlite3.open('data/snapmacro.db');
    const scenarioHash = hashScenario(targetSpec, screenshot);

    const preference = await db.get(
      'SELECT preferred_element, user_confidence FROM element_preferences WHERE scenario_hash = ? ORDER BY user_confidence DESC LIMIT 1',
      [scenarioHash]
    );

    return preference ? JSON.parse(preference.preferred_element) : null;
  }
}

function hashScenario(targetSpec: any, screenshot: string): string {
  // Simple hash: combine target text + screenshot checksum
  const crypto = require('crypto');
  const data = JSON.stringify(targetSpec) + screenshot;
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 16);
}
```

**Updated: executeClick() in Phase 2**
```typescript
async function executeClick(targetSpec: any, state: WorkflowState) {
  const currentScreenshot = await captureScreen();
  const learner = new PreferenceLearner();

  // Step 1: Check if we have a stored preference for this scenario
  const preferredElement = await learner.getPreferredElement(targetSpec, currentScreenshot);
  
  if (preferredElement && preferredElement.confidence > 0.7) {
    console.log(`Using preferred element (confidence: ${preferredElement.confidence})`);
    const [x, y] = preferredElement.position;
    robotjs.moveMouse(x, y);
    robotjs.mouseClick();
    return;
  }

  // Step 2: Fall back to normal detection
  const element = await pythonVisionServer.post('/find_element', {
    target_spec: targetSpec,
    screenshot_b64: currentScreenshot
  });

  if (element?.confidence > 0.85) {
    const [x, y] = element.position;
    robotjs.moveMouse(x, y);
    robotjs.mouseClick();
  } else if (element?.confidence > 0.3) {
    // Ambiguous; ask user
    const candidates = await pythonVisionServer.post('/get_candidates', {
      target_spec: targetSpec,
      screenshot_b64: currentScreenshot
    });

    // Show correction UI
    mainWindow.webContents.send('correction:needed', {
      candidates,
      screenshot: currentScreenshot
    });

    const correctedElement = await waitForUserCorrection();
    const [x, y] = correctedElement.position;
    robotjs.moveMouse(x, y);
    robotjs.mouseClick();

    // Record preference for future
    await learner.recordPreference(state.getCurrentMacroId(), {
      failed_target: targetSpec,
      user_selection: correctedElement,
      screenshot: currentScreenshot
    });
  }
}
```

---

### Phase 2.5: Drift Detection & Alerts (Week 6)

**Deliverable:** System detects when UI changes and alerts user.

**Backend (drift-detector.ts):**
```typescript
export class DriftDetector {
  async detectDrift(macroId: string, action: any, currentScreenshot: string) {
    // Check if element used to exist but now missing
    const element = await findElement(action.target, currentScreenshot);

    if (!element || element.confidence < 0.5) {
      await this.logAlert(macroId, {
        alert_type: 'element_not_found',
        action_description: action.description,
        screenshot_path: currentScreenshot
      });

      return {
        driftDetected: true,
        alertType: 'element_not_found',
        suggestion: `The "${action.target.text_content}" button seems to have moved or changed. Run macro with corrections enabled to update it.`
      };
    }

    // Check if position changed significantly
    const previousPosition = action.target.recorded_coordinates;
    const currentPosition = [element.position[0], element.position[1]];
    const distance = Math.sqrt(
      Math.pow(previousPosition[0] - currentPosition[0], 2) +
      Math.pow(previousPosition[1] - currentPosition[1], 2)
    );

    if (distance > 100) {
      await this.logAlert(macroId, {
        alert_type: 'element_moved',
        distance,
        action_description: action.description,
        screenshot_path: currentScreenshot
      });

      return {
        driftDetected: true,
        alertType: 'element_moved',
        suggestion: `The "${action.target.text_content}" button moved ${Math.round(distance)}px. Macro still works but might fail if it moves further.`
      };
    }

    return { driftDetected: false };
  }

  async logAlert(macroId: string, alert: any) {
    const db = await sqlite3.open('data/snapmacro.db');

    const existing = await db.get(
      'SELECT * FROM macro_drift_alerts WHERE macro_id = ? AND alert_type = ?',
      [macroId, alert.alert_type]
    );

    if (existing) {
      await db.run(
        'UPDATE macro_drift_alerts SET occurrence_count = occurrence_count + 1, last_occurrence = CURRENT_TIMESTAMP WHERE id = ?',
        [existing.id]
      );
    } else {
      await db.run(
        'INSERT INTO macro_drift_alerts (id, macro_id, alert_type, screenshot_path) VALUES (?, ?, ?, ?)',
        [uuid(), macroId, alert.alert_type, alert.screenshot_path]
      );
    }
  }

  async getAlerts(macroId: string) {
    const db = await sqlite3.open('data/snapmacro.db');
    return db.all(
      'SELECT alert_type, occurrence_count, last_occurrence FROM macro_drift_alerts WHERE macro_id = ? ORDER BY last_occurrence DESC',
      [macroId]
    );
  }
}
```

**Frontend (AdvancedAnalytics.tsx):**
```typescript
export const AdvancedAnalytics = ({ macroId }) => {
  const [alerts, setAlerts] = useState([]);
  const [trends, setTrends] = useState([]);

  useEffect(() => {
    const fetchData = async () => {
      const alertsData = await window.electron.invoke('drift:get-alerts', { macroId });
      setAlerts(alertsData);

      // Fetch failure trends
      const trendsData = await window.electron.invoke('analytics:get-trends', { macroId });
      setTrends(trendsData);
    };
    fetchData();
  }, [macroId]);

  return (
    <div className="p-8">
      <h2 className="text-2xl font-bold mb-6">Advanced Analytics</h2>

      {/* Drift Alerts */}
      <div className="mb-8">
        <h3 className="text-lg font-semibold mb-4">⚠️ UI Drift Alerts</h3>
        {alerts.length === 0 ? (
          <p className="text-gray-600">No drift detected. UI is stable.</p>
        ) : (
          <div className="space-y-3">
            {alerts.map((alert, idx) => (
              <div key={idx} className={`p-4 rounded border-l-4 ${alert.alert_type === 'element_not_found' ? 'border-red-500 bg-red-50' : 'border-yellow-500 bg-yellow-50'}`}>
                <p className="font-semibold">{alert.alert_type}</p>
                <p className="text-sm text-gray-600">Occurred {alert.occurrence_count} times</p>
                <p className="text-xs text-gray-500">Last: {new Date(alert.last_occurrence).toLocaleString()}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Failure Trends */}
      <div>
        <h3 className="text-lg font-semibold mb-4">📊 Failure Trends</h3>
        <LineChart width={600} height={300} data={trends}>
          <CartesianGrid />
          <XAxis dataKey="date" />
          <YAxis />
          <Tooltip />
          <Line type="monotone" dataKey="failures" stroke="#ef4444" />
        </LineChart>
      </div>
    </div>
  );
};
```

---

### Phase 2.6: Preference Suggestions UI (Week 7)

**Deliverable:** When user corrects macro, system suggests saving preference globally.

**Frontend (PreferenceSuggestions.tsx):**
```typescript
export const PreferenceSuggestions = ({ macroId, recentCorrections }) => {
  const [suggestions, setSuggestions] = useState([]);

  useEffect(() => {
    // Get top suggestions from corrections
    const topSuggestions = recentCorrections
      .slice(0, 5)
      .map((correction) => ({
        id: correction.id,
        description: `Next time, prefer "${correction.user_selection.text_content}" for "${correction.failed_target.text_content}"`,
        confidence: correction.confidence || 0.7
      }));
    setSuggestions(topSuggestions);
  }, [recentCorrections]);

  const handleApplySuggestion = async (suggestionId: string) => {
    await window.electron.invoke('preference:apply-suggestion', { macroId, suggestionId });
    alert('Preference saved!');
  };

  return (
    <div className="p-6 bg-blue-50 rounded border border-blue-200">
      <h3 className="text-lg font-semibold mb-4">💡 Suggestions</h3>
      {suggestions.length === 0 ? (
        <p className="text-gray-600">No suggestions yet. Keep correcting macros!</p>
      ) : (
        <div className="space-y-3">
          {suggestions.map((suggestion) => (
            <div key={suggestion.id} className="flex items-center justify-between bg-white p-3 rounded">
              <div>
                <p className="text-sm">{suggestion.description}</p>
                <p className="text-xs text-gray-500">Confidence: {Math.round(suggestion.confidence * 100)}%</p>
              </div>
              <button onClick={() => handleApplySuggestion(suggestion.id)} className="px-3 py-1 bg-blue-500 text-white rounded text-sm">
                Apply
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
```

---

### Phase 2.7: Integration & Polish (Week 8)

**Deliverable:** Connect all Phase 2 components, test end-to-end.

**Tasks:**
- Update main app navigation to include macro editor
- Ensure flowchart editor loads existing macros for editing
- Test cross-app workflows with sample macros
- Verify preference learning works across corrections
- Polish UI for preference suggestions
- Add error handling for edge cases

**Key files to update:**
- `frontend/src/App.tsx` → Add routes for editor, analytics
- `backend/src/ipc-handlers.ts` → Add all Phase 2 IPC handlers
- `backend/src/app.ts` → Initialize state manager on startup

---

## Phase 2 UI Layout

```
SnapMacro - Phase 2

Home Screen
├── My Macros [List]
│   ├── Export & Email (2 runs, 100%, edit ✏️)
│   ├── Fill Form (5 runs, 80%, edit ✏️)
│   └── ...
└── [+ Record New] [+ Create Flowchart] [Analytics]

Macro Editor (Flowchart)
├── Left Sidebar: Node Types
│   ├── + Action
│   ├── + If/Else
│   ├── + Loop
│   ├── + Switch App
│   └── + Set Variable
├── Canvas: Drag-drop nodes
└── Bottom: [Save] [Test] [Cancel]

Advanced Analytics
├── ⚠️ UI Drift Alerts
├── 📊 Failure Trends
├── 💡 Preference Suggestions
└── Success Rate + Run History
```

---

## Phase 2 Completion Checklist

- [ ] State manager tracks variables, clipboard, app context
- [ ] Can create macros using flowchart editor (no coding)
- [ ] Conditionals (if/else) execute correctly
- [ ] Loops execute with safety limits
- [ ] Cross-app workflows switch between apps
- [ ] Preference learning stores user choices
- [ ] Drift detection alerts on UI changes
- [ ] Suggestions UI appears after corrections
- [ ] Advanced analytics show trends + alerts
- [ ] All Phase 1 features still work
- [ ] End-to-end test: record → edit → add conditions → execute successfully

---

## Phase 2 Success Criteria

✅ **Record → Edit → Execute** works with flowchart
✅ **Variables and state** tracked across steps
✅ **Conditionals & loops** functional
✅ **Cross-app workflows** working
✅ **Preference learning** from corrections
✅ **Drift detection** alerting on UI changes
✅ **No coding needed** to build macros

---

## What Phase 2 Does NOT Include

❌ Full RLHF model training
❌ Community marketplace
❌ Voice input (just keyboard triggers)
❌ Live preview animations
❌ Cross-platform (Windows only for now)
❌ Multi-user sync
❌ Advanced gesture recognition

**These can be added in Phase 3+.**

---

## Tech Stack Addition (Phase 2)

| Layer | Tech | New Tools |
|-------|------|-----------|
| **Frontend** | React Flow, zustand | Node-based flowchart editor |
| **Backend** | Enhanced executor | Compiler, state manager, drift detection |
| **Database** | Extended schema | Preferences, workflows, alerts |

**No major new dependencies; mostly architectural.**

---

## Estimated Effort

- **Weeks 1–8**: ~2 months for a 2-person team (one frontend/backend, one vision)
- Flowchart editor: 2 weeks
- State manager: 1 week
- Conditionals & loops: 1 week
- Preference learning: 1 week
- Drift detection: 1 week
- Integration & polish: 1 week

---

## Architecture Notes

**Phase 1 + Phase 2 together:**
- No major refactoring needed
- State manager is isolated, easy to test
- Flowchart compiler is separate from executor
- Preferences stored in DB, no ML overhead
- Drift detection is passive logging

**Result:** A robust, professional automation app suitable for real-world use.

---

## Next Steps After Phase 2

Once Phase 2 is shipped:

1. Add **voice triggers** ("Alexa, run macro")
2. Add **advanced RLHF** (if data volume justifies it)
3. Add **cross-platform support** (Mac, Linux)
4. Add **team sharing** (multi-user)
5. Add **API** (let other apps trigger macros)

But Phase 2 alone is a complete, usable product.
