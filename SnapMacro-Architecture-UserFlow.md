# SnapMacro: System Architecture & User Flow Design

This document translates the Phase 1 and Phase 2 build guides into concrete system architecture diagrams and detailed user flows.

---

## Executive Summary

**SnapMacro** is a desktop macro automation tool that uses Vision-Language Models (VLMs) to intelligently record, replay, and adapt user actions across applications.

| Phase | Duration | Vision |
|-------|----------|--------|
| **Phase 1** | 9 weeks | "Record → Replay → Correct → Adapt" |
| **Phase 2** | 8 weeks | "Workflows → Editing → Intelligence" |

---

## Phase 1: Core Architecture

### System Overview

```mermaid
graph TB
    subgraph "User Interface Layer"
        A[Electron App]
        B[React Frontend]
    end

    subgraph "Backend Layer"
        C[Node.js Backend]
        D[IPC Handlers]
        E[Executor Engine]
        F[Storage Module]
    end

    subgraph "Vision Layer"
        G[Python Flask Server]
        H[Screen Capture]
        I[VLM Client - GPT-4V]
        J[Element Detector]
        K[OCR - Tesseract]
    end

    subgraph "Data Layer"
        L[(SQLite DB)]
        M[/Screenshots/]
        N[/Recordings/]
    end

    A --> D
    B --> A
    D --> E
    D --> F
    E --> G
    F --> L
    G --> H
    G --> I
    G --> J
    G --> K
    H --> M
    H --> N
```

### Component Details

#### Frontend (Electron + React)

| Component | Purpose | Key Features |
|-----------|---------|--------------|
| `RecordingUI.tsx` | Start/stop recording | Timer display, visual overlay |
| `PlaybackUI.tsx` | Execute macros | Progress indicator, step tracking |
| `CorrectionUI.tsx` | User disambiguation | Screenshot overlay, element selection |
| `MacroList.tsx` | Manage saved macros | List view, success rates |
| `SimpleAnalytics.tsx` | Performance dashboard | Charts, failure analysis |

#### Backend (Node.js)

| Module | Responsibility |
|--------|----------------|
| `ipc-handlers.ts` | Electron IPC bridge between frontend ↔ backend |
| `executor.ts` | Orchestrate action playback with robotjs |
| `recorder.ts` | Capture screen frames + input events |
| `state.ts` | Track current macro and execution state |
| `storage.ts` | SQLite CRUD operations |

#### Vision (Python Flask)

| Module | Function |
|--------|----------|
| `server.py` | HTTP API (port 5000) |
| `screen_capture.py` | ~5 FPS screenshot capture using mss |
| `vlm_client.py` | GPT-4V API integration |
| `element_detector.py` | Multi-strategy element finding |
| `demo_parser.py` | Raw recording → semantic actions |

### Data Schema (Phase 1)

```mermaid
erDiagram
    macros {
        TEXT id PK
        TEXT name
        TEXT description
        JSON actions
        TIMESTAMP created_at
        INT version
    }
    
    macro_runs {
        TEXT id PK
        TEXT macro_id FK
        TIMESTAMP run_timestamp
        BOOLEAN success
        INT failed_at_step
        TEXT error_message
        INT execution_time_ms
    }
    
    corrections {
        TEXT id PK
        TEXT macro_id FK
        INT step_number
        JSON failed_target
        JSON user_selection
        TEXT screenshot_path
        TIMESTAMP timestamp
    }
    
    macros ||--o{ macro_runs : "has runs"
    macros ||--o{ corrections : "has corrections"
```

### Element Detection Strategy

```mermaid
flowchart TD
    A[Receive Target Spec] --> B{VLM Detection}
    B -->|confidence > 0.85| C[✓ Execute Click]
    B -->|0.5 < confidence < 0.85| D{OCR Fallback}
    B -->|confidence < 0.5| E{OCR Fallback}
    
    D -->|Text Found| C
    D -->|Not Found| F{Coordinate Fallback}
    
    E -->|Text Found| G[Ambiguous - Ask User]
    E -->|Not Found| F
    
    F -->|Recorded coords exist| G
    F -->|No coords| H[✗ Fail - Cannot Find]
    
    G --> I[CorrectionUI]
    I --> J[User Selects Element]
    J --> K[Log Correction]
    K --> C
```

---

## Phase 1: User Flow

### Flow 1: Recording a New Macro

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Frontend
    participant BE as Backend
    participant PY as Python Vision
    participant DB as Database

    U->>FE: Click "Record New"
    FE->>BE: IPC: recording:start
    BE->>PY: Start screen capture loop
    Note over BE: Hook keyboard/mouse events
    
    loop Every 200ms
        PY->>PY: Capture frame (5 FPS)
        BE->>BE: Log input events
    end
    
    U->>FE: Click "Stop Recording"
    FE->>BE: IPC: recording:stop
    BE->>BE: Save raw recording to disk
    BE->>FE: Return recording_id
    
    FE->>BE: IPC: macro:extract-actions
    BE->>PY: POST /extract_actions
    
    loop For each action group
        PY->>PY: Call VLM to detect elements
        PY->>PY: Link inputs to UI elements
    end
    
    PY->>BE: Return semantic action list
    BE->>FE: Display extracted actions
    
    U->>FE: Review & click "Save Macro"
    FE->>BE: IPC: macro:save
    BE->>DB: INSERT INTO macros
    DB->>FE: Confirm saved
```

### Flow 2: Playing a Macro

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Frontend
    participant BE as Backend
    participant PY as Python Vision
    participant SYS as System (robotjs)
    participant DB as Database

    U->>FE: Select macro & click "Play"
    FE->>BE: IPC: macro:play {macroId}
    BE->>DB: Load macro actions
    
    loop For each action
        BE->>BE: Capture current screenshot
        BE->>PY: POST /find_element
        PY->>PY: VLM + OCR detection
        
        alt High Confidence (>0.85)
            PY->>BE: Return position
            BE->>SYS: robotjs.moveMouse + click
        else Ambiguous (0.5-0.85)
            PY->>BE: Return candidates
            BE->>FE: correction:needed
            FE->>U: Show CorrectionUI
            U->>FE: Select correct element
            FE->>BE: correction:submit
            BE->>SYS: Execute corrected click
            BE->>DB: Log correction
        else Not Found (<0.5)
            BE->>FE: Macro failed
        end
        
        BE->>BE: Wait 200ms
    end
    
    BE->>DB: Log macro_run result
    BE->>FE: Return success/failed
```

### Flow 3: Correction Loop

```mermaid
flowchart TD
    A[Macro Execution Fails] --> B[System Takes Screenshot]
    B --> C[Request Candidates from VLM]
    C --> D[Display CorrectionUI]
    D --> E{User Selects Element}
    E --> F[Execute Corrected Action]
    F --> G[Save Correction to DB]
    G --> H[Continue Macro]
    
    style D fill:#ffd700
    style E fill:#90EE90
```

---

## Phase 2: Extended Architecture

### System Overview (Phase 2 Additions)

```mermaid
graph TB
    subgraph "Phase 2 Frontend Additions"
        A1[MacroEditor.tsx]
        A2[EditorCanvas.tsx]
        A3[ConditionalNode.tsx]
        A4[LoopNode.tsx]
        A5[AdvancedAnalytics.tsx]
        A6[PreferenceSuggestions.tsx]
    end
    
    subgraph "Phase 2 Backend Additions"
        B1[state-manager.ts]
        B2[macro-compiler.ts]
        B3[drift-detector.ts]
        B4[preference-learner.ts]
    end
    
    subgraph "Phase 2 Vision Additions"
        C1[preference_memory.py]
        C2[drift_analyzer.py]
    end
    
    subgraph "Phase 2 Data Additions"
        D1[(workflow_context)]
        D2[(element_preferences)]
        D3[(macro_drift_alerts)]
        D4[(macro_flowchart)]
        D5[(preference_history)]
    end
    
    A1 --> B2
    A5 --> B3
    A6 --> B4
    B1 --> D1
    B4 --> D2
    B3 --> D3
    B2 --> D4
```

### State Manager Architecture

```mermaid
classDiagram
    class WorkflowState {
        -variables: Record<string, any>
        -clipboard: string
        -currentApp: string
        -windowFocusOrder: string[]
        -lastScreenshot: string
        -executionContext: Record<string, any>
        +setVariable(name, value)
        +getVariable(name): any
        +setClipboard(text)
        +getClipboard(): string
        +setCurrentApp(appName)
        +getCurrentApp(): string
        +switchToApp(appName)
        +serialize(): string
    }
```

### Macro Editor Node Types

```mermaid
flowchart LR
    subgraph "Node Types"
        A[Action Node]
        B[Condition Node]
        C[Loop Node]
        D[Switch App Node]
        E[Variable Node]
    end
    
    A --> |"Click, Type, Wait"| F[Single Output]
    B --> |"If/Else"| G[True/False Branches]
    C --> |"While/Repeat"| H[Body Loop]
    D --> |"Focus Window"| I[App Context Change]
    E --> |"Set/Get"| J[State Modification]
```

### Extended Data Schema (Phase 2)

```mermaid
erDiagram
    workflow_context {
        TEXT id PK
        TEXT macro_run_id FK
        TEXT variable_name
        TEXT variable_value
        TIMESTAMP timestamp
    }
    
    element_preferences {
        TEXT id PK
        TEXT scenario_hash UK
        JSON preferred_element
        REAL user_confidence
        INT correction_count
        TIMESTAMP last_updated
    }
    
    macro_drift_alerts {
        TEXT id PK
        TEXT macro_id FK
        TEXT alert_type
        TIMESTAMP detected_at
        TIMESTAMP last_occurrence
        INT occurrence_count
        TEXT screenshot_path
    }
    
    macro_flowchart {
        TEXT id PK
        TEXT macro_id FK
        TEXT flowchart_json
        INT version
        TIMESTAMP created_at
    }
    
    preference_history {
        TEXT id PK
        TEXT macro_id FK
        TEXT correction_id FK
        TEXT preference_type
        JSON preference_value
        TIMESTAMP timestamp
    }
    
    macro_runs ||--o{ workflow_context : "has context"
    macros ||--o{ macro_drift_alerts : "has alerts"
    macros ||--o{ macro_flowchart : "has flowchart"
    macros ||--o{ preference_history : "has history"
```

---

## Phase 2: User Flow

### Flow 4: Creating Macro via Flowchart Editor

```mermaid
sequenceDiagram
    participant U as User
    participant FE as MacroEditor
    participant RF as ReactFlow Canvas
    participant BE as Backend
    participant DB as Database

    U->>FE: Click "Create Flowchart"
    FE->>RF: Initialize empty canvas
    
    U->>FE: Drag "Action" from sidebar
    FE->>RF: Add ActionNode at position
    
    U->>FE: Configure node (Click "Submit")
    FE->>RF: Update node.data
    
    U->>FE: Add "Condition" node
    U->>FE: Connect edges (True/False branches)
    
    U->>FE: Add "Loop" node
    U->>FE: Configure loop condition
    
    U->>FE: Click "Save Macro"
    FE->>BE: IPC: macro:save-flowchart
    BE->>BE: compileFlowchart(nodes, edges)
    Note over BE: Topological sort + compile to actions
    BE->>DB: UPDATE macros SET actions
    BE->>DB: INSERT INTO macro_flowchart
    DB->>FE: Confirm saved
```

### Flow 5: Cross-App Workflow Execution

```mermaid
sequenceDiagram
    participant U as User
    participant BE as Executor
    participant SM as StateManager
    participant SYS as System
    participant APP1 as Excel
    participant APP2 as Gmail

    U->>BE: Play cross-app macro
    BE->>SM: Initialize WorkflowState
    
    BE->>SM: setCurrentApp("Excel")
    BE->>APP1: Click "Export"
    BE->>SM: setVariable("file", "report.csv")
    
    BE->>SM: switchToApp("Gmail")
    SM->>SYS: Alt+Tab
    SYS->>APP2: Bring to foreground
    
    BE->>APP2: Click "Compose"
    BE->>SM: getVariable("file")
    SM->>BE: "report.csv"
    BE->>APP2: Type "{{ file }}" → "report.csv"
    BE->>APP2: Click "Send"
    
    BE->>SM: serialize()
    SM->>BE: Final state JSON
```

### Flow 6: Preference Learning

```mermaid
flowchart TD
    A[User Corrects Element] --> B[Hash Scenario]
    B --> C{Preference Exists?}
    C -->|No| D[Create New Preference]
    C -->|Yes| E[Increment Confidence]
    D --> F[Store in element_preferences]
    E --> F
    
    G[Next Execution] --> H[Check Preferences First]
    H --> I{Confidence > 0.7?}
    I -->|Yes| J[Use Preferred Element]
    I -->|No| K[Normal VLM Detection]

    style A fill:#ffd700
    style J fill:#90EE90
```

### Flow 7: Drift Detection & Alerts

```mermaid
flowchart TD
    A[Macro Executes] --> B[Capture Current Screenshot]
    B --> C[Find Element]
    C --> D{Element Found?}
    
    D -->|No| E[Log: element_not_found]
    D -->|Yes| F{Position Changed?}
    
    F -->|>100px| G[Log: element_moved]
    F -->|<100px| H[Continue Normally]
    
    E --> I[(macro_drift_alerts)]
    G --> I
    
    I --> J[AdvancedAnalytics.tsx]
    J --> K[Display Alerts to User]

    style E fill:#ff6b6b
    style G fill:#ffd93d
    style H fill:#90EE90
```

---

## Complete User Journey

### Phase 1 Journey: First-Time User

```mermaid
journey
    title Phase 1: Record → Replay → Correct
    section Recording
      Open SnapMacro: 5: User
      Click Record New: 5: User
      Perform task in target app: 4: User
      Click Stop Recording: 5: User
      Review extracted actions: 4: User
      Save macro: 5: User
    section Playback
      Select macro from list: 5: User
      Click Play: 5: User
      Watch macro execute: 4: User, System
    section Correction
      Macro fails on element: 2: System
      View CorrectionUI: 3: User
      Select correct element: 4: User
      Macro continues: 5: System
    section Analytics
      View success rate: 5: User
      See failure patterns: 4: User
```

### Phase 2 Journey: Power User

```mermaid
journey
    title Phase 2: Edit → Enhance → Monitor
    section Visual Editing
      Open Macro Editor: 5: User
      Drag nodes onto canvas: 5: User
      Add conditional logic: 4: User
      Add loop for batch: 4: User
      Save flowchart: 5: User
    section Cross-App Workflow
      Create multi-app macro: 4: User
      Add app switch nodes: 4: User
      Use variables between apps: 5: User
      Test full workflow: 5: User
    section Smart Learning
      System suggests preferences: 5: System
      User approves suggestion: 5: User
      Future runs use preference: 5: System
    section Drift Monitoring
      View Advanced Analytics: 5: User
      See UI drift alerts: 4: User, System
      Update macro if needed: 4: User
```

---

## Technology Stack Summary

| Layer | Phase 1 | Phase 2 Additions |
|-------|---------|-------------------|
| **Frontend** | Electron, React, TypeScript, TailwindCSS, Recharts, zustand | ReactFlow (flowchart editor) |
| **Backend** | Node.js, robotjs, sqlite3, express | State manager, compiler, drift detector |
| **Vision** | Python, Flask, OpenAI GPT-4V, pytesseract, mss | Preference memory, drift analyzer |
| **Database** | SQLite (3 tables) | SQLite (8 tables total) |

---

## API Endpoints (Python Vision Server)

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/find_element` | POST | Locate element in screenshot |
| `/get_candidates` | POST | Return multiple element candidates |
| `/extract_actions` | POST | Parse recording into actions |

---

## Success Metrics

### Phase 1 Targets
- ✅ End-to-end Record → Replay works
- ✅ VLM finds elements after UI changes
- ✅ Correction loop is intuitive
- ✅ <10 second execution for 5-10 steps

### Phase 2 Targets
- ✅ Flowchart editor requires no coding
- ✅ Cross-app workflows functional
- ✅ Preference learning reduces corrections
- ✅ Drift detection alerts on UI changes
