# SnapMacro Phase 1: Core App Build Guide

## Phase 1 Vision (9 Weeks)
**"Record → Replay → Correct → Adapt"**

Build a minimal but fully functional app where:
1. User **records** a task once (screen + inputs)
2. System **extracts** semantic actions
3. System **replays** the macro
4. When macro **fails to find an element**, user **corrects it**
5. Macro **adapts** to minor UI changes (layout, theme, resolution)
6. Basic **logging** tracks success/failure

**That's it. Everything else (cross-app workflows, advanced editor, RLHF) is Phase 2.**

---

## Architecture: Phase 1 Simplified

```
SnapMacro Phase 1/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── RecordingUI.tsx         # Start/stop recording
│   │   │   ├── PlaybackUI.tsx          # Play macro, show progress
│   │   │   ├── CorrectionUI.tsx        # Disambiguate when system unsure
│   │   │   ├── MacroList.tsx           # List saved macros
│   │   │   └── SimpleAnalytics.tsx     # Success rate, run count
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── public/
│   └── package.json
├── backend/
│   ├── src/
│   │   ├── ipc-handlers.ts             # Electron IPC bridge
│   │   ├── executor.ts                 # Play actions
│   │   ├── state.ts                    # Current macro + app state
│   │   ├── storage.ts                  # SQLite wrapper
│   │   └── app.ts
│   └── package.json
├── vision/
│   ├── src/
│   │   ├── screen_capture.py
│   │   ├── vlm_client.py
│   │   ├── element_detector.py
│   │   ├── demo_parser.py
│   │   └── server.py                   # Flask HTTP server
│   └── requirements.txt
├── data/
│   ├── macros/
│   ├── screenshots/
│   └── snapmacro.db
└── README.md
```

---

## Phase 1 Phases (Week-by-Week)

### Phase 1.0: Setup (Week 1)

**Deliverable:** Boilerplate project structure, Electron app runs, Python server spins up.

**Tasks:**

1. **Frontend setup:**
   ```bash
   npm create vite@latest snapmacro-ui -- --template react-ts
   npm install electron electron-builder
   npm install tailwindcss recharts zustand
   ```

2. **Backend setup:**
   ```bash
   mkdir backend && cd backend && npm init -y
   npm install electron robotjs sqlite3 express node-ipc
   ```

3. **Python setup:**
   ```bash
   cd vision
   python -m venv venv
   source venv/bin/activate  # or venv\Scripts\activate on Windows
   pip install -r requirements.txt
   ```

**Python requirements.txt:**
```
openai>=1.0
pillow>=10
opencv-python>=4.8
pytesseract>=0.3.10
mss>=9.0
requests>=2.31
flask>=2.3
python-dotenv>=1.0
```

4. **Database initialization:**
   ```bash
   sqlite3 data/snapmacro.db < schema.sql
   ```

**schema.sql:**
```sql
CREATE TABLE IF NOT EXISTS macros (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  actions JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  version INT DEFAULT 1
);

CREATE TABLE IF NOT EXISTS macro_runs (
  id TEXT PRIMARY KEY,
  macro_id TEXT NOT NULL,
  run_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  success BOOLEAN,
  failed_at_step INT,
  error_message TEXT,
  execution_time_ms INT,
  FOREIGN KEY (macro_id) REFERENCES macros(id)
);

CREATE TABLE IF NOT EXISTS corrections (
  id TEXT PRIMARY KEY,
  macro_id TEXT NOT NULL,
  step_number INT,
  failed_target JSON,
  user_selection JSON,
  screenshot_path TEXT,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (macro_id) REFERENCES macros(id)
);
```

**Entry points:**
- `frontend/src/main.tsx` → React app
- `backend/src/app.ts` → Electron main process
- `vision/src/server.py` → Flask server (port 5000)

---

### Phase 1.1: Screen Capture & Input Recording (Weeks 2–3)

**Deliverable:** Click "Start Recording" → records screen + user inputs → saves raw data

**Frontend (RecordingUI.tsx):**
```typescript
// Components:
// - Button: "Start Recording"
// - Button: "Stop Recording"
// - Status: "Recording... 45 seconds"
// - Visual: Screen highlight overlay

export const RecordingUI = () => {
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);

  const handleStartRecording = () => {
    // Send IPC message to backend
    window.electron.send('recording:start');
    setIsRecording(true);
  };

  const handleStopRecording = () => {
    window.electron.send('recording:stop');
    setIsRecording(false);
    // Backend will return raw recording data
  };

  return (
    <div className="p-8">
      <h2 className="text-2xl font-bold mb-4">Record a Macro</h2>
      <button
        onClick={handleStartRecording}
        disabled={isRecording}
        className="px-6 py-2 bg-blue-500 text-white rounded"
      >
        {isRecording ? 'Recording...' : 'Start Recording'}
      </button>
      {isRecording && <p className="mt-4">{duration}s elapsed</p>}
    </div>
  );
};
```

**Backend (ipc-handlers.ts):**
```typescript
import { ipcMain } from 'electron';
import { startRecording, stopRecording } from './recorder';

ipcMain.handle('recording:start', async () => {
  // 1. Ask Python vision server to start capturing frames
  // 2. Hook global keyboard/mouse events using robotjs
  // 3. Store { frame, inputs } pairs
  await startRecording();
});

ipcMain.handle('recording:stop', async () => {
  // 1. Stop frame capture
  // 2. Stop input hooks
  // 3. Return raw recording object
  const recording = await stopRecording();
  return recording;
});
```

**Backend (recorder.ts):**
```typescript
import { spawn } from 'child_process';
import robotjs from 'robotjs';

let recordingProcess;
let inputEvents = [];

export async function startRecording() {
  // Spawn Python process to start screen capture
  recordingProcess = spawn('python', ['vision/src/screen_capture.py']);

  // Hook global mouse/keyboard events
  robotjs.keyToggle('shift', 'down');
  // Poll for events every 50ms
  const hook = setInterval(() => {
    // Capture keyboard + mouse state
    inputEvents.push({
      type: 'mouse' | 'keyboard',
      x: robotjs.getMousePos().x,
      y: robotjs.getMousePos().y,
      timestamp: Date.now()
    });
  }, 50);

  recordingProcess.on('close', () => clearInterval(hook));
}

export async function stopRecording() {
  recordingProcess.kill();
  return {
    frames: [], // Will be populated by Python
    inputs: inputEvents,
    duration: Date.now() // Total time
  };
}
```

**Python (vision/src/screen_capture.py):**
```python
from mss import mss
import json
import time
import base64
from PIL import Image
import io

sct = mss()
frames = []
start_time = time.time()

def capture_loop():
    """Capture screen at ~5 fps"""
    while True:
        screenshot = sct.grab(sct.monitors[1])  # Primary monitor
        
        # Convert to PNG bytes
        img = Image.frombytes('RGB', screenshot.size, screenshot.rgb)
        buffered = io.BytesIO()
        img.save(buffered, format='PNG')
        img_b64 = base64.b64encode(buffered.getvalue()).decode()
        
        frame = {
            'image_b64': img_b64,
            'timestamp': time.time() - start_time
        }
        frames.append(frame)
        
        time.sleep(0.2)  # 5 fps

# IPC: Listen for 'stop' command from Node backend
# When stop received, serialize and return all frames
```

**Storage:**
- Save raw recording (frames + inputs) to disk as JSON in `data/recordings/{recording_id}.json`
- Not inserted into DB yet; just raw data waiting for extraction

---

### Phase 1.2: Action Extraction (Weeks 4–5)

**Deliverable:** Convert recording (frames + inputs) → list of semantic actions

**Flow:**
```
Raw Recording (100 frames + input events)
  ↓
Python: Segment frames into action groups
  ↓
For each group, call VLM: "What UI element is being clicked/typed?"
  ↓
Link input events to UI elements
  ↓
Output: [ { action: 'click', target: {...}, timestamp: 2.5 }, ... ]
```

**Backend (ipc-handlers.ts):**
```typescript
ipcMain.handle('macro:extract-actions', async (event, recordingId: string) => {
  // 1. Load raw recording from disk
  // 2. Send to Python: "extract_actions(recording)"
  // 3. Get back action list
  // 4. Save to DB as new macro
  
  const actions = await pythonVisionServer.post('/extract_actions', {
    recording_id: recordingId
  });
  
  return actions;
});
```

**Python (vision/src/demo_parser.py):**
```python
def extract_actions_from_recording(recording_id: str):
    """
    Input: recording_id → load frames + input events
    Output: [ { action, target, params, timestamp } ]
    """
    
    # Load recording
    with open(f'data/recordings/{recording_id}.json') as f:
        recording = json.load(f)
    
    frames = recording['frames']
    inputs = recording['inputs']
    
    # Step 1: Segment frames into actions
    # Group consecutive frames without input as "wait" actions
    # Group frames with input as "click/type/drag" actions
    
    action_groups = segment_frames(frames, inputs)
    
    # Step 2: For each group, ask VLM what happened
    actions = []
    for i, group in enumerate(action_groups):
        frame_sample = group['frames'][0]  # First frame of action
        input_event = group.get('input')
        
        # Query VLM
        elements = vlm_detect_elements(frame_sample['image_b64'])
        
        # Link input to element
        if input_event:
            if input_event['type'] == 'mouse_click':
                target_element = find_element_near_coords(
                    elements, 
                    input_event['x'], 
                    input_event['y']
                )
                actions.append({
                    'action': 'click',
                    'target': {
                        'semantic_type': target_element['type'],  # 'button', 'input', etc.
                        'text_content': target_element.get('text'),
                        'visual_context': target_element.get('description'),
                        'confidence_threshold': 0.85,
                        'recorded_coordinates': [input_event['x'], input_event['y']]
                    },
                    'metadata': {
                        'app': detect_active_app(frame_sample),
                        'timestamp': group['frames'][0]['timestamp']
                    }
                })
            elif input_event['type'] == 'keyboard_type':
                actions.append({
                    'action': 'type',
                    'target': find_focused_input(elements),
                    'parameters': { 'text': input_event['text'] },
                    'metadata': { 'timestamp': group['timestamp'] }
                })
        else:
            # No input, probably a wait action
            actions.append({
                'action': 'wait',
                'condition': { 'type': 'duration', 'seconds': group['duration'] },
                'metadata': { 'timestamp': group['timestamp'] }
            })
    
    return actions

def vlm_detect_elements(image_b64: str):
    """Call VLM to detect all clickable elements in screenshot."""
    from openai import OpenAI
    
    client = OpenAI(api_key=os.getenv('OPENAI_API_KEY'))
    
    response = client.chat.completions.create(
        model='gpt-4-vision-preview',
        messages=[{
            'role': 'user',
            'content': [
                {
                    'type': 'image_url',
                    'image_url': { 'url': f'data:image/png;base64,{image_b64}' }
                },
                {
                    'type': 'text',
                    'text': '''Identify all interactive elements (buttons, text inputs, links, dropdowns, etc.) in this screenshot.
                    For each element, return:
                    - type: 'button' | 'input' | 'link' | 'dropdown' | 'checkbox' | etc.
                    - text: label or visible text
                    - approximate_position: [x, y, width, height] as rough estimates
                    - description: brief context (e.g., "near top-right", "below email body")
                    
                    Return as JSON array.'''
                }
            ]
        }]
    )
    
    return json.loads(response.choices[0].message.content)
```

**Frontend (PlaybackUI.tsx):**
After extraction, show user the extracted action list for review:
```typescript
export const ActionReviewUI = ({ actions }) => {
  return (
    <div className="p-8">
      <h2 className="text-2xl font-bold mb-4">Extracted Actions</h2>
      <div className="space-y-4">
        {actions.map((action, idx) => (
          <div key={idx} className="border p-4 rounded bg-gray-50">
            <strong>Step {idx + 1}:</strong> {action.action}
            {action.target?.text_content && (
              <p className="text-sm text-gray-600">Target: {action.target.text_content}</p>
            )}
          </div>
        ))}
      </div>
      <button className="mt-8 px-6 py-2 bg-green-500 text-white rounded">
        Save Macro
      </button>
    </div>
  );
};
```

**Storage:**
- Save extracted actions to DB as macro:
  ```sql
  INSERT INTO macros (id, name, description, actions, created_at)
  VALUES ('macro_1', 'Export and Email', '...', '[{...}]', NOW());
  ```

---

### Phase 1.3: Macro Replay (Playback Engine) (Weeks 5–6)

**Deliverable:** Click "Play Macro" → system executes stored actions on screen

**Frontend (PlaybackUI.tsx):**
```typescript
export const PlaybackUI = ({ macroId }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [status, setStatus] = useState('idle');

  const handlePlay = async () => {
    setIsPlaying(true);
    const result = await window.electron.invoke('macro:play', { macroId });
    setIsPlaying(false);
    setStatus(result.success ? 'completed' : 'failed');
  };

  return (
    <div className="p-8">
      <h2 className="text-2xl font-bold mb-4">Play Macro</h2>
      <button
        onClick={handlePlay}
        disabled={isPlaying}
        className="px-6 py-2 bg-blue-500 text-white rounded"
      >
        {isPlaying ? `Playing... Step ${currentStep}` : 'Play'}
      </button>
      <p className="mt-4">Status: {status}</p>
    </div>
  );
};
```

**Backend (executor.ts):**
```typescript
import robotjs from 'robotjs';

export async function playMacro(macroId: string) {
  // 1. Load macro from DB
  const macro = await loadMacroFromDB(macroId);
  const actions = macro.actions;

  let success = true;
  let failedAtStep = -1;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    
    try {
      if (action.action === 'click') {
        await executeClick(action.target);
        await sleep(200); // Brief pause between actions
      } else if (action.action === 'type') {
        await executeType(action.parameters.text);
        await sleep(100);
      } else if (action.action === 'wait') {
        await sleep(action.condition.seconds * 1000);
      }
    } catch (error) {
      console.error(`Failed at step ${i}:`, error);
      success = false;
      failedAtStep = i;
      break;
    }
  }

  // Log result
  await logMacroRun({
    macro_id: macroId,
    success,
    failed_at_step: failedAtStep,
    execution_time_ms: Date.now(),
    error_message: success ? null : 'Element not found or action failed'
  });

  return { success, failedAtStep };
}

async function executeClick(targetSpec: any) {
  // For Phase 1: Simple approach (can be enhanced later with VLM)
  // If recorded_coordinates exist, use them
  // Otherwise, ask user to help find element
  
  const { recorded_coordinates } = targetSpec;
  if (recorded_coordinates) {
    const [x, y] = recorded_coordinates;
    robotjs.moveMouse(x, y);
    robotjs.mouseClick();
  } else {
    throw new Error('Cannot find element; need user help');
  }
}

async function executeType(text: string) {
  // Type text character by character
  for (const char of text) {
    robotjs.typeString(char);
    await sleep(10);
  }
}
```

**Logging:**
```typescript
async function logMacroRun(data: any) {
  const db = await sqlite3.open('data/snapmacro.db');
  await db.run(
    'INSERT INTO macro_runs (id, macro_id, success, failed_at_step, error_message, execution_time_ms) VALUES (?, ?, ?, ?, ?, ?)',
    [uuid(), data.macro_id, data.success, data.failed_at_step, data.error_message, data.execution_time_ms]
  );
}
```

---

### Phase 1.4: VLM-Based Element Detection (Weeks 6–7)

**Deliverable:** When clicking, use VLM to find element instead of just relying on recorded coordinates.

**Motivation:** Macro should work even if button moved slightly or resolution changed.

**Backend (executor.ts - updated):**
```typescript
async function executeClick(targetSpec: any) {
  // Phase 1.4: Try VLM first
  
  // 1. Take current screenshot
  const currentScreenshot = await captureScreen();
  
  // 2. Call Python vision module to find target element
  const element = await pythonVisionServer.post('/find_element', {
    target_spec: targetSpec,
    screenshot_b64: currentScreenshot
  });
  
  if (element && element.confidence > 0.85) {
    // High confidence; click it
    const [x, y] = element.position;
    robotjs.moveMouse(x, y);
    robotjs.mouseClick();
  } else if (element && element.confidence > 0.5) {
    // Medium confidence; ask user for confirmation
    throw new Error('AMBIGUOUS: ' + JSON.stringify(element));
  } else {
    // Low confidence; ask user for help
    throw new Error('NOT_FOUND');
  }
}
```

**Python (vision/src/element_detector.py):**
```python
def find_element(target_spec: dict, screenshot_b64: str):
    """
    Find element in current screenshot matching target_spec.
    
    Strategies (Phase 1: Simple version):
    1. VLM semantic search
    2. OCR fallback (if VLM uncertain)
    3. Recorded coordinates (last resort)
    """
    
    # Decode screenshot
    import base64
    img_bytes = base64.b64decode(screenshot_b64)
    from PIL import Image
    import io
    img = Image.open(io.BytesIO(img_bytes))
    
    # Strategy 1: Ask VLM to find matching element
    elements = vlm_detect_elements(screenshot_b64)
    
    matched = None
    max_confidence = 0
    
    for elem in elements:
        # Score element match against target_spec
        score = 0
        
        if target_spec.get('text_content') and elem.get('text'):
            if target_spec['text_content'].lower() in elem['text'].lower():
                score += 0.6
        
        if target_spec.get('semantic_type') == elem.get('type'):
            score += 0.4
        
        if score > max_confidence:
            max_confidence = score
            matched = elem
    
    if matched and max_confidence > 0.5:
        return {
            'position': [matched['x'], matched['y']],
            'confidence': max_confidence,
            'strategy': 'vlm'
        }
    
    # Strategy 2: OCR (if looking for text)
    if target_spec.get('text_content'):
        ocr_result = ocr_find_text(target_spec['text_content'], img)
        if ocr_result:
            return {
                'position': ocr_result['position'],
                'confidence': 0.65,
                'strategy': 'ocr'
            }
    
    # Strategy 3: Fallback to recorded coordinates
    recorded = target_spec.get('recorded_coordinates')
    if recorded:
        return {
            'position': recorded,
            'confidence': 0.3,
            'strategy': 'fallback'
        }
    
    return None

def ocr_find_text(text: str, image):
    """Use Tesseract to find text location."""
    import pytesseract
    
    data = pytesseract.image_to_data(image, output_type=pytesseract.Output.DICT)
    
    for i, word in enumerate(data['text']):
        if text.lower() in word.lower():
            x, y, w, h = data['left'][i], data['top'][i], data['width'][i], data['height'][i]
            return {
                'position': [x + w // 2, y + h // 2],  # Center of text
                'bbox': [x, y, w, h]
            }
    
    return None
```

**Python (vision/src/server.py):**
```python
from flask import Flask, request, jsonify
import json
from element_detector import find_element

app = Flask(__name__)

@app.route('/find_element', methods=['POST'])
def find_element_endpoint():
    data = request.json
    target_spec = data['target_spec']
    screenshot_b64 = data['screenshot_b64']
    
    result = find_element(target_spec, screenshot_b64)
    return jsonify(result or { 'found': False })

if __name__ == '__main__':
    app.run(port=5000)
```

---

### Phase 1.5: Correction Loop (Weeks 7–8)

**Deliverable:** When macro fails ("Element not found"), user corrects it, system remembers.

**Frontend (CorrectionUI.tsx):**
```typescript
export const CorrectionUI = ({ failureContext, onCorrection }) => {
  const [selectedElement, setSelectedElement] = useState(null);

  return (
    <div className="p-8">
      <h2 className="text-2xl font-bold mb-4">Help Me Find This Element</h2>
      
      {/* Show screenshot with detected elements highlighted */}
      <div className="relative mb-4">
        <img src={failureContext.screenshot} className="max-w-full border" />
        
        {failureContext.candidates.map((candidate, idx) => (
          <div
            key={idx}
            className={`absolute border-2 cursor-pointer ${
              selectedElement === idx ? 'border-green-500' : 'border-gray-300'
            }`}
            style={{
              left: candidate.x,
              top: candidate.y,
              width: candidate.width,
              height: candidate.height
            }}
            onClick={() => setSelectedElement(idx)}
          >
            <span className="text-sm bg-white">{candidate.text}</span>
          </div>
        ))}
      </div>

      {selectedElement !== null && (
        <button
          onClick={() => onCorrection(failureContext.candidates[selectedElement])}
          className="px-6 py-2 bg-green-500 text-white rounded"
        >
          This is the one
        </button>
      )}
    </div>
  );
};
```

**Backend:**
When `find_element` returns `AMBIGUOUS` or `NOT_FOUND`:

```typescript
async function executeClick(targetSpec: any) {
  const currentScreenshot = await captureScreen();
  
  try {
    const element = await pythonVisionServer.post('/find_element', {
      target_spec: targetSpec,
      screenshot_b64: currentScreenshot
    });
    
    if (element?.confidence > 0.85) {
      // Execute click
      const [x, y] = element.position;
      robotjs.moveMouse(x, y);
      robotjs.mouseClick();
    } else if (element?.confidence > 0.3) {
      // Ambiguous; ask user
      const candidates = await pythonVisionServer.post('/get_candidates', {
        target_spec: targetSpec,
        screenshot_b64: currentScreenshot
      });
      
      // Send IPC to frontend with correction UI
      mainWindow.webContents.send('correction:needed', {
        macro_id: macroId,
        step: currentStep,
        failed_target: targetSpec,
        candidates: candidates,
        screenshot: currentScreenshot
      });
      
      // Wait for user correction
      const correctedElement = await new Promise(resolve => {
        ipcMain.once('correction:submit', (event, data) => resolve(data));
      });
      
      // Execute corrected click
      const [x, y] = correctedElement.position;
      robotjs.moveMouse(x, y);
      robotjs.mouseClick();
      
      // Save correction for learning
      await logCorrection({
        macro_id: macroId,
        step: currentStep,
        failed_target: targetSpec,
        user_selection: correctedElement,
        screenshot_path: currentScreenshot
      });
    } else {
      throw new Error('Element not found and no candidates');
    }
  } catch (error) {
    throw error;
  }
}

function logCorrection(data: any) {
  const db = await sqlite3.open('data/snapmacro.db');
  await db.run(
    'INSERT INTO corrections (id, macro_id, step_number, failed_target, user_selection, screenshot_path) VALUES (?, ?, ?, ?, ?, ?)',
    [uuid(), data.macro_id, data.step, JSON.stringify(data.failed_target), JSON.stringify(data.user_selection), data.screenshot_path]
  );
}
```

---

### Phase 1.6: Robustness & Adaptation (Week 8)

**Deliverable:** Macro works after minor UI changes (resolution, theme, layout shift).

**Key insight:** Because we're using VLM + OCR + spatial context (not just coordinates), macros already adapt to:
- Resolution changes (VLM understands relative positions)
- Theme changes (OCR still finds text; VLM understands button shapes)
- Small layout shifts (if button moved 50px, VLM still finds it)

**No extra code needed; Phase 1.4 already handles this.**

However, add **robustness fallbacks**:

```typescript
// In executor.ts
async function executeClick(targetSpec: any) {
  const strategies = [
    { name: 'vlm', fn: () => findViaVLM(targetSpec) },
    { name: 'ocr', fn: () => findViaOCR(targetSpec) },
    { name: 'coordinates', fn: () => findViaCoordinates(targetSpec) }
  ];

  for (const strategy of strategies) {
    try {
      const element = await strategy.fn();
      if (element && element.confidence > 0.5) {
        console.log(`Found via ${strategy.name}`);
        const [x, y] = element.position;
        robotjs.moveMouse(x, y);
        robotjs.mouseClick();
        return;
      }
    } catch (error) {
      console.log(`${strategy.name} failed, trying next...`);
      continue;
    }
  }

  // All strategies exhausted
  throw new Error('Could not find element with any strategy');
}
```

---

### Phase 1.7: Simple Analytics (Week 9)

**Deliverable:** Dashboard showing: macro success rate, run count, failure points.

**Frontend (SimpleAnalytics.tsx):**
```typescript
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';

export const SimpleAnalytics = ({ macroId }) => {
  const [runs, setRuns] = useState([]);
  const [successRate, setSuccessRate] = useState(0);

  useEffect(() => {
    const data = await window.electron.invoke('analytics:get', { macroId });
    setRuns(data.runs);
    setSuccessRate(data.successRate);
  }, [macroId]);

  const failureByStep = {};
  runs
    .filter(r => !r.success)
    .forEach(r => {
      failureByStep[r.failed_at_step] = (failureByStep[r.failed_at_step] || 0) + 1;
    });

  return (
    <div className="p-8">
      <h2 className="text-2xl font-bold mb-4">Analytics</h2>
      
      <div className="grid grid-cols-2 gap-4 mb-8">
        <div className="bg-blue-100 p-4 rounded">
          <p className="text-gray-600">Success Rate</p>
          <p className="text-3xl font-bold">{(successRate * 100).toFixed(1)}%</p>
        </div>
        <div className="bg-green-100 p-4 rounded">
          <p className="text-gray-600">Total Runs</p>
          <p className="text-3xl font-bold">{runs.length}</p>
        </div>
      </div>

      <h3 className="text-lg font-semibold mb-4">Failures by Step</h3>
      <BarChart width={600} height={300} data={Object.entries(failureByStep).map(([step, count]) => ({ step, count }))}>
        <CartesianGrid />
        <XAxis dataKey="step" />
        <YAxis />
        <Tooltip />
        <Bar dataKey="count" fill="#8884d8" />
      </BarChart>
    </div>
  );
};
```

**Backend (analytics.ts):**
```typescript
ipcMain.handle('analytics:get', async (event, { macroId }) => {
  const db = await sqlite3.open('data/snapmacro.db');
  
  const runs = await db.all(
    'SELECT * FROM macro_runs WHERE macro_id = ? ORDER BY run_timestamp DESC LIMIT 100',
    [macroId]
  );
  
  const successCount = runs.filter(r => r.success).length;
  const successRate = successCount / runs.length;
  
  return { runs, successRate };
});
```

---

## Phase 1 UI Layout (Minimal)

```
SnapMacro - Phase 1

┌─────────────────────────────────────────────────┐
│  Home                                           │
├─────────────────────────────────────────────────┤
│  My Macros                                      │
│  ┌──────────────────────────────────────────┐  │
│  │ • Export & Email (2 runs, 100% success)  │  │
│  │ • Fill Form (5 runs, 80% success)        │  │
│  │ • Download Files (1 run, 100% success)   │  │
│  └──────────────────────────────────────────┘  │
│                                                 │
│  [+ Record New]  [Play Selected]  [Analytics]  │
└─────────────────────────────────────────────────┘
```

---

## Phase 1 Completion Checklist

- [ ] Electron app launches
- [ ] Can record screen + user inputs
- [ ] Actions extracted using VLM
- [ ] Macro replays without errors on same app
- [ ] User can correct misidentified elements
- [ ] Corrections logged to DB
- [ ] Macro works after minor UI changes (VLM finds elements)
- [ ] Simple analytics dashboard shows success rate
- [ ] Save/load macros from SQLite
- [ ] No manual pixel coordinates in stored macros
- [ ] Macro replay completes in < 10 seconds total for 5–10 steps

---

## Phase 1 Success Criteria

✅ **Record → Extract → Replay** works end-to-end
✅ **VLM-based element finding** so macros survive layout/theme changes
✅ **Interactive correction** when system unsure
✅ **Basic logging** to track performance
✅ **Single-app workflows** (all actions in one app)

---

## What Phase 1 Does NOT Include

❌ Cross-app workflows
❌ Advanced macro editor (flowchart, conditionals, loops)
❌ Live preview
❌ RLHF training
❌ Community marketplace
❌ Voice input
❌ Accessibility features (eye tracking, etc.)

**These all go into Phase 2.**

---

## Tech Stack Summary (Phase 1 Only)

| Layer | Tech | Purpose |
|-------|------|---------|
| **Frontend** | Electron, React, TypeScript, TailwindCSS, Recharts | UI for recording, playback, correction, analytics |
| **Backend** | Node.js, robotjs, sqlite3, express | Action executor, IPC, storage |
| **Vision** | Python, Flask, OpenAI GPT-4V, pytesseract, mss | Screenshot capture, element detection, OCR |
| **Database** | SQLite | Macros, runs, corrections, logs |

**No RLHF, no advanced models, no multi-app state manager yet.**

---

## Estimated Effort

- **Weeks 1–9**: ~2–2.5 months for a 2-person team
- Working in parallel: one person on frontend/backend, one on Python vision
- Assumes familiarity with Electron, Node.js, React, Python

---

## Next Steps After Phase 1

Once Phase 1 is solid and tested:

1. Add **state manager** for tracking variables/clipboard across steps
2. Add **macro editor** with visual flowchart and conditionals
3. Add **cross-app support** (switch windows, manage context)
4. Add **RLHF** for smarter element preferences
5. Add **advanced analytics** and drift detection

Phase 2 builds on Phase 1's foundation without requiring major architectural changes.
