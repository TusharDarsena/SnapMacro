# TASK: Make VLM Provider Swappable via Environment Variable

## Context
`engine/vlm.py` currently only supports the Anthropic API.
This task makes it support 4 providers: `anthropic`, `openai`, `gemini`, `ollama`.
The active provider is controlled entirely by environment variables — no code changes needed to switch.

**Scope: only 3 files change. Do not touch anything else.**

---

## File 1 of 3 — `.env`

Replace the entire contents of `.env` with:
```
# --- VLM Configuration ---
# VLM_MODE: "mock" = no API calls, instant fake data (use for dev + demo)
#           "api"  = real vision model call (use for evaluation/research)
VLM_MODE=mock

# VLM_PROVIDER (only used when VLM_MODE=api):
#   anthropic  → Claude claude-sonnet-4-6  (needs ANTHROPIC_API_KEY)
#   openai     → GPT-4o             (needs OPENAI_API_KEY)
#   gemini     → Gemini 1.5 Flash   (needs GEMINI_API_KEY) — cheapest option
#   ollama     → LLaVA local model  (no key needed, needs Ollama running)
VLM_PROVIDER=anthropic

# --- API Keys (only the key matching VLM_PROVIDER is used) ---
ANTHROPIC_API_KEY=your_anthropic_key_here
OPENAI_API_KEY=your_openai_key_here
GEMINI_API_KEY=your_gemini_key_here
# Ollama needs no key — just https://ollama.ai installed + `ollama pull llava`

# --- Engine ---
SNAPMACRO_PORT=7433
```

Also update `.env.example` with identical contents but all key values replaced with `your_key_here`.

---

## File 2 of 3 — `engine/vlm.py`

**Replace the entire file** with exactly this:

```python
"""
engine/vlm.py

Multi-provider VLM enrichment for the MacroCompiler.

Controlled by two environment variables:
  VLM_MODE=mock   → instant fake enrichment, no API calls (default)
  VLM_MODE=api    → real vision model call using VLM_PROVIDER

  VLM_PROVIDER=anthropic  → Claude claude-sonnet-4-6
  VLM_PROVIDER=openai     → GPT-4o
  VLM_PROVIDER=gemini     → Gemini 1.5 Flash
  VLM_PROVIDER=ollama     → LLaVA (local, no API key needed)
"""

import os
import base64
import json
from io import BytesIO

VLM_MODE = os.getenv("VLM_MODE", "mock")
VLM_PROVIDER = os.getenv("VLM_PROVIDER", "anthropic").lower()

# Shared prompt template — same for all providers
_PROMPT = (
    "You are helping compile a desktop automation macro. "
    "The user just clicked something on screen. "
    "The OS accessibility data says: role={role}, label='{label}', parent='{parent}'. "
    "Based on the screenshot, identify what was clicked.\n\n"
    "Reply with JSON only — no markdown, no explanation:\n"
    '{"visual_context": "brief description of where/what the element is", '
    '"suggested_label": "best human-readable label for this element", '
    '"suggested_role": "AXButton|AXTextField|AXMenuItem|AXLink|AXCheckBox|AXOther", '
    '"confidence": 0.0}'
)


def enrich_step(event: dict) -> dict:
    """
    Main entry point called by compiler.py.

    Takes a raw recorded event dict and returns enrichment fields:
      visual_context, suggested_label, suggested_role, confidence, source

    Only call this for click events where ax_element has no label —
    all other cases should skip VLM enrichment entirely.
    """
    if VLM_MODE == "mock":
        return _mock_enrich(event)

    try:
        return _api_enrich(event)
    except Exception as e:
        print(f"[VLM] {VLM_PROVIDER} enrichment failed: {e} — falling back to mock", flush=True)
        return _mock_enrich(event)


def _mock_enrich(event: dict) -> dict:
    """
    Returns plausible fake enrichment using whatever AX data already exists.
    No network call. No API key. Safe to use during development and live demo.
    """
    ax = event.get("ax_element") or {}
    return {
        "visual_context": "interactive element in application window",
        "suggested_label": ax.get("label") or ax.get("value") or "Element",
        "suggested_role": ax.get("role") or "AXButton",
        "confidence": 0.75,
        "source": "mock"
    }


def _api_enrich(event: dict) -> dict:
    """Dispatch to the correct provider based on VLM_PROVIDER env var."""
    if VLM_PROVIDER == "anthropic":
        return _enrich_anthropic(event)
    elif VLM_PROVIDER == "openai":
        return _enrich_openai(event)
    elif VLM_PROVIDER == "gemini":
        return _enrich_gemini(event)
    elif VLM_PROVIDER == "ollama":
        return _enrich_ollama(event)
    else:
        raise ValueError(f"Unknown VLM_PROVIDER: '{VLM_PROVIDER}'. "
                         f"Must be one of: anthropic, openai, gemini, ollama")


def _capture_screenshot_b64() -> str:
    """Capture the current screen and return as base64 PNG string."""
    from PIL import ImageGrab
    img = ImageGrab.grab()
    buf = BytesIO()
    img.save(buf, format="PNG")
    return base64.standard_b64encode(buf.getvalue()).decode()


def _build_prompt(event: dict) -> str:
    ax = event.get("ax_element") or {}
    return _PROMPT.format(
        role=ax.get("role", "unknown"),
        label=ax.get("label", ""),
        parent=ax.get("parent_label", "")
    )


def _parse_response(text: str, source: str) -> dict:
    """Strip markdown fences if present, parse JSON, add source field."""
    text = text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        text = "\n".join(lines[1:-1] if lines[-1] == "```" else lines[1:])
    result = json.loads(text)
    result["source"] = source
    return result


# ---------------------------------------------------------------------------
# Provider implementations
# ---------------------------------------------------------------------------

def _enrich_anthropic(event: dict) -> dict:
    import anthropic

    client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
    screenshot_b64 = _capture_screenshot_b64()
    prompt = _build_prompt(event)

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=300,
        messages=[{
            "role": "user",
            "content": [
                {"type": "image", "source": {
                    "type": "base64",
                    "media_type": "image/png",
                    "data": screenshot_b64
                }},
                {"type": "text", "text": prompt}
            ]
        }]
    )
    return _parse_response(response.content[0].text, "anthropic")


def _enrich_openai(event: dict) -> dict:
    import openai

    client = openai.OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
    screenshot_b64 = _capture_screenshot_b64()
    prompt = _build_prompt(event)

    response = client.chat.completions.create(
        model="gpt-4o",
        max_tokens=300,
        messages=[{
            "role": "user",
            "content": [
                {"type": "image_url", "image_url": {
                    "url": f"data:image/png;base64,{screenshot_b64}"
                }},
                {"type": "text", "text": prompt}
            ]
        }]
    )
    return _parse_response(response.choices[0].message.content, "openai")


def _enrich_gemini(event: dict) -> dict:
    import google.generativeai as genai
    from PIL import ImageGrab

    genai.configure(api_key=os.getenv("GEMINI_API_KEY"))
    model = genai.GenerativeModel("gemini-1.5-flash")

    # Gemini takes a PIL image directly — no need to base64 encode
    img = ImageGrab.grab()
    prompt = _build_prompt(event)

    response = model.generate_content([img, prompt])
    return _parse_response(response.text, "gemini")


def _enrich_ollama(event: dict) -> dict:
    """
    Uses a locally running Ollama instance with the LLaVA model.
    Requires: https://ollama.ai installed + `ollama pull llava` run once.
    No API key needed. Runs entirely on your machine.
    """
    import requests

    screenshot_b64 = _capture_screenshot_b64()
    prompt = _build_prompt(event)

    response = requests.post(
        "http://localhost:11434/api/generate",
        json={
            "model": "llava",
            "prompt": prompt,
            "images": [screenshot_b64],
            "stream": False
        },
        timeout=30
    )
    response.raise_for_status()
    return _parse_response(response.json()["response"], "ollama")
```

---

## File 3 of 3 — `engine/requirements.txt`

**Replace the entire file** with:
```
# Core
pynput>=1.7.6
Pillow>=10.0.0
python-dotenv>=1.0.0

# macOS Accessibility API
pyobjc-core>=9.0
pyobjc-framework-ApplicationServices>=9.0
pyobjc-framework-Quartz>=9.0
AppKit

# OCR fallback (stub for now — install anyway so import doesn't fail)
pytesseract>=0.3.10

# VLM providers — install only what you need based on VLM_PROVIDER
# anthropic (default):
anthropic>=0.20.0
# openai:
openai>=1.0.0
# gemini:
google-generativeai>=0.5.0
# ollama: no pip package needed — uses requests (already a transitive dep)
requests>=2.31.0
```

---

## Verification

After making the changes, run these checks in order:

**Check 1 — mock mode works (no API key needed):**
```bash
cd engine
echo '{"id":"v1","command":"PING","payload":{}}' | VLM_MODE=mock python3 main.py
# Must return pong with no import errors
```

**Check 2 — provider env var is read correctly:**
```bash
cd engine
python3 -c "
import os
os.environ['VLM_MODE'] = 'mock'
from vlm import enrich_step, VLM_MODE, VLM_PROVIDER
print('VLM_MODE:', VLM_MODE)
print('VLM_PROVIDER:', VLM_PROVIDER)
result = enrich_step({'event_type': 'click', 'ax_element': {'role': 'AXButton', 'label': ''}})
print('Mock result:', result)
assert result['source'] == 'mock'
assert result['suggested_role'] == 'AXButton'
print('PASS')
"
```

**Check 3 — unknown provider raises clearly:**
```bash
cd engine
python3 -c "
import os
os.environ['VLM_MODE'] = 'api'
os.environ['VLM_PROVIDER'] = 'badprovider'
from vlm import enrich_step
result = enrich_step({'event_type': 'click', 'ax_element': {}})
# Should fall back to mock and print a warning — NOT crash the engine
print('Fallback result source:', result['source'])
assert result['source'] == 'mock'
print('PASS')
"
```

**Check 4 — dotenv loads correctly from engine/main.py:**

Add this at the very top of `engine/main.py`, before any other imports:
```python
from dotenv import load_dotenv
import os
load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), '..', '.env'))
```

This ensures `.env` is loaded when the engine is spawned as a subprocess by Electron.
Without this line, `os.getenv("VLM_MODE")` returns `None` and defaults to `"mock"` silently —
which is safe but means `VLM_MODE=api` in `.env` would be ignored.

---

## Notes for the developer

- `VLM_MODE=mock` is the correct setting for the March 12 demo — do not change it on demo day
- To test a real provider: set `VLM_MODE=api`, set `VLM_PROVIDER=gemini` (cheapest), add your `GEMINI_API_KEY`, then record a macro with an unlabelled element
- Ollama requires a one-time setup: install from https://ollama.ai then run `ollama pull llava` in terminal — after that it works with no internet connection
- The `source` field in every enrichment result tells you which provider was actually used — check it in the compiled MacroProgram JSON to confirm the right one fired
