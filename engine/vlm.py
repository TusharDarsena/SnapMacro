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
        print(
            f"[VLM] {VLM_PROVIDER} enrichment failed: {e} — falling back to mock",
            flush=True,
        )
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
        "source": "mock",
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
        raise ValueError(
            f"Unknown VLM_PROVIDER: '{VLM_PROVIDER}'. "
            f"Must be one of: anthropic, openai, gemini, ollama"
        )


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
        parent=ax.get("parent_label", ""),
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
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": "image/png",
                            "data": screenshot_b64,
                        },
                    },
                    {"type": "text", "text": prompt},
                ],
            }
        ],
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
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:image/png;base64,{screenshot_b64}"},
                    },
                    {"type": "text", "text": prompt},
                ],
            }
        ],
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
            "stream": False,
        },
        timeout=30,
    )
    response.raise_for_status()
    return _parse_response(response.json()["response"], "ollama")
