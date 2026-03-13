# SnapMacro 3.0 — Presentation Transcript
### 20-minute spoken script · 13 slides

---

## SLIDE 1 — Title (0:00 – 0:45)

So — this is SnapMacro 3.0.

It's a desktop automation tool. You record something you do on your computer — composing an email, filling a form, clicking through a workflow — and it replays that exact sequence automatically, whenever you want.

That's the one-line version. The interesting part is *how* it does that, and why the approach is different from what the industry is doing right now.

---

## SLIDE 2 — The Problem (0:45 – 2:30)

If you've looked at any AI desktop agent recently — Claude Computer Use, GPT-4o with screen access — they all work the same way. Every single action goes through this loop:

Take a screenshot. Send it to a cloud model. Wait for the model to tell you what to click. Execute that click. Then repeat.

It works. But the numbers are brutal. Every step takes 5 to 15 seconds. A 5-step workflow takes 25 to 75 seconds. And you're paying per API call, every time the macro runs.

And if your internet drops? The whole thing breaks. These agents are completely online-dependent.

---

## SLIDE 3 — Literature Review (2:30 – 4:30)

To understand where SnapMacro fits, let's look at the existing landscape.

Traditionally, we had standard RPA — Robotic Process Automation, tools like UiPath. It uses native OS APIs, which makes it fast and zero-cost at runtime. But it's incredibly brittle. If a button moves even slightly, the script breaks permanently.

The industry then swung to the other extreme — screenshot-loop VLM agents. These are highly adaptable because they see the screen like a human. But they introduce massive latency and cost money on every single click.

SnapMacro 3.0 is designed as the bridge between these two. We use a VLM strictly during compilation to identify unlabelled elements — that's where we get the adaptability. But because we compile that down into a JSON artifact that runs natively on the OS Accessibility API, we get the deterministic speed and zero runtime cost of traditional RPA.

Best of both worlds.

---

## SLIDE 4 — The Solution (4:30 – 6:00)

The core thesis is simple: separate the AI work from the execution work.

We use AI exactly once — at compile time. You do a human demonstration, our compiler runs, and the result is a JSON document we call a MacroProgram. That document contains everything needed to replay the workflow.

After that? No AI. No screenshots. No cloud calls. The MacroProgram runs entirely offline using the operating system's native Accessibility API — sub-second execution on workflows that would take a screenshot agent a full minute.

---

## SLIDE 5 — Architecture (6:00 – 7:30)

Two layers. At the top, the Electron shell — React frontend, five pages: Dashboard, Recorder, Editor, Benchmark, and Memory.

At the bottom, the Python engine — recording, compiling, executing, and talking to AI models when needed.

They communicate through a bridge: Electron spawns Python as a child process, and they exchange newline-delimited JSON over stdin and stdout. Every command has an ID, every response carries it back — fully asynchronous.

Clean separation: Electron owns the UI and database, Python owns the intelligence.

---

## SLIDE 6 — Phase 1: Recording (7:30 – 10:00)

When you hit Start Recording, React sends a command over the IPC bridge, Python receives it, and pynput activates — listening system-wide to every mouse click and keypress.

Most screen recorders just log coordinates. "Click at 450, 320." That's fragile — if the window moves, the macro breaks.

We do something different. For every click, we query the OS Accessibility API: *what semantic element is at this position?* We get back the role — button, text field, menu item — and the label. We store that instead of coordinates.

The JSON on the right shows a real recorded event: a click on an AXButton labeled "Compose" in Gmail. That's what gets captured every single time you click.

---

## SLIDE 7 — Phase 2: Cleaning the Raw Data (10:00 – 11:30)

When you stop recording, the raw event list is messy. The compiler's first job is cleaning it up.

Two steps. First, noise filtering — accidental double-clicks within 50 milliseconds get collapsed to one. Modifier-only keypresses get dropped.

Second, grouping consecutive typing. "hello@gmail.com" fires 18 separate key events. We merge them into one single type step with the full value. Five characters become one clean action.

These two steps cut the noise before any intelligence runs.

---

## SLIDE 8 — Phase 2: VLM Enrichment & Assembly (11:30 – 13:30)

Now the smart part.

If a clicked element had no accessibility label — an icon-only button the OS never named — we take a screenshot and ask a vision model: what is this, what role should it have, what label makes sense. That answer gets attached to the step so execution can find the element by meaning, not by pixel position.

The provider panel shows this is fully swappable via one environment variable — Anthropic, OpenAI, Gemini, or a local Ollama model. No code changes. And the default is `VLM_MODE=mock` — no API key, no network call, zero latency. That's the correct setting for a live demo.

Steps four and five assemble everything into the final MacroProgram — typed steps with SemanticTargets, wrapped with a permissions manifest and variables.

---

## SLIDE 9 — Phase 3: Execution (13:30 – 16:30)

Execution uses a three-tier fallback chain — and this is genuinely cross-platform.

Tier one: Accessibility API. On macOS that's AXUIElement; on Linux it's AT-SPI. BFS through the OS tree, match by role, label, and parent. Fast, reliable, fully offline.

If that fails — tier two: a script fallback. On macOS, AppleScript. On Linux, wmctrl and xdotool. Direct application commands, bypassing the accessibility tree.

If that also fails — tier three: OCR. Screenshot, pytesseract reads all visible text, xdotool clicks the matching word. Brute-force, but it works when everything else doesn't.

On the right, the `on_failure` policy gives four options when all tiers fail. "pause" is the most powerful: execution stops, a modal shows the current screen state, the user corrects the target manually. That correction gets saved to the database — it's a live RLHF training signal.

And at the bottom right: the Memory Graph. Every successful run writes edges — from-app, action, to-app. Over time the system builds a weighted map of how your workflows connect across applications. That's what powers the Memory page, and it's what makes this genuinely learn over time.

---

## SLIDE 10 — Benchmark Results (16:30 – 18:00)

The results follow directly from the architecture.

85x faster than screenshot-loop agents. A 5-step macro that takes a VLM agent 25 to 75 seconds runs in under a second with SnapMacro. Each step averages around 100 milliseconds.

Zero API cost at runtime — because the AI computation was paid once, at compile time. Macros run offline indefinitely after that.

The key insight is the design principle: move the AI work upfront, compile it out, and let the runtime be pure deterministic replay. Same idea as compiling code instead of interpreting it every time.

---

## SLIDE 11 — Plan of Action (18:00 – 19:00)

We've completed the core system. The engine, the UI, the Linux AT-SPI integration, multi-provider VLM support, the ReactFlow editor, the full SQLite schema, and the RLHF pause/resume modal.

Three things remain for the midterm scope. First, Windows OS support — the Accessibility API stubs currently return "Not Implemented" and need to be built out. Second, the RLHF UI — the database schema for tracking corrections exists, but the dedicated interface for reviewing and acting on that loop is still pending. Third, the macro marketplace — sharing compiled JSON workflows between users.

The progress bar at the bottom shows where we stand: 5 of 8 milestones complete.

---

## SLIDE 12 — Conclusion & Future Directions (19:00 – 19:45)

In conclusion — SnapMacro 3.0 proves the core thesis. You do not need to call an expensive AI model for every single click. By moving AI reasoning to compile time, we eliminate the latency and cost barriers of desktop automation entirely.

For future directions, three things. First, self-healing workflows — using the RLHF corrections table to automatically repair broken semantic targets, so one manual fix heals the macro permanently. Second, full cross-platform portability — a macro recorded on Linux should execute deterministically on Windows through semantic mapping. Third, the community ecosystem — a marketplace where users share zero-cost, compiled automation workflows.

---

## SLIDE 13 — Q&A (19:45 – 20:00)

That's the full system.

I'll open the floor now. The topics on the right are areas I can go deeper on — the IPC bridge, compilation heuristics, the three-tier fallback chain, VLM provider switching, and the Memory Graph.

Thank you.

---

*Estimated delivery: ~19:45. Slides 7 and 8 together cover compilation — aim for the natural turn between them at the 11:30 mark.*

---

### Demo Day Checklist
- **`VLM_MODE=mock`** — do not change this on demo day. No network calls, no Wi-Fi risk.
- **You're on Linux.** Tier-2 uses `wmctrl / xdotool`, not AppleScript. Tier-3 OCR uses `pytesseract + xdotool`. Both are tested on your machine.
- **Slides already show both platforms** — no mismatch if the audience asks about macOS vs Linux.
