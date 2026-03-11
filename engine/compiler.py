import uuid
from datetime import datetime, timezone
from typing import Any


class MacroCompiler:
    def compile(self, events: list[dict]) -> dict:
        """
        Convert raw RecordedEvents into a MacroProgram.
        Steps:
        1. Filter noise (sub-50ms duplicate clicks, modifier-only keystrokes)
        2. Group consecutive type events into single 'type' steps
        3. Convert each event to a MacroStep with SemanticTarget
        4. Build PermissionManifest from steps
        5. Return CompilationResult
        """
        if not events:
            return {
                "success": False,
                "errors": ["No events to compile"],
                "warnings": [],
                "stats": {
                    "raw_events": 0,
                    "compiled_steps": 0,
                    "removed_redundant": 0,
                    "enriched_by_vlm": 0,
                },
            }

        warnings: list[str] = []
        enriched_by_vlm = 0

        # Step 1: Filter noise
        filtered = self._filter_noise(events)
        removed = len(events) - len(filtered)

        # Step 2: Group type events
        grouped = self._group_type_events(filtered)

        # Step 3: Convert to MacroSteps
        steps: list[dict] = []
        for ev in grouped:
            step, was_enriched = self._event_to_step(ev)
            if step:
                steps.append(step)
                if was_enriched:
                    enriched_by_vlm += 1
            else:
                warnings.append(
                    f"Could not compile event: {ev.get('event_type')} at {ev.get('timestamp')}"
                )

        if not steps:
            return {
                "success": False,
                "errors": ["No compilable steps found"],
                "warnings": warnings,
                "stats": {
                    "raw_events": len(events),
                    "compiled_steps": 0,
                    "removed_redundant": removed,
                    "enriched_by_vlm": 0,
                },
            }

        # Step 4: Build manifest
        permissions = self._build_manifest(steps)

        # Step 5: Assemble MacroProgram
        now = datetime.now(timezone.utc).isoformat()
        macro: dict[str, Any] = {
            "id": str(uuid.uuid4()),
            "name": "Untitled Macro",
            "description": f"Recorded macro with {len(steps)} steps",
            "version": "1.0.0",
            "created_at": now,
            "updated_at": now,
            "permissions": permissions,
            "steps": steps,
            "variables": {},
            "tags": [],
            "execution_stats": {
                "run_count": 0,
                "avg_duration_ms": 0,
                "success_rate": 0,
                "last_run": None,
            },
        }

        return {
            "success": True,
            "macro": macro,
            "warnings": warnings,
            "errors": [],
            "stats": {
                "raw_events": len(events),
                "compiled_steps": len(steps),
                "removed_redundant": removed,
                "enriched_by_vlm": enriched_by_vlm,
            },
        }

    def _filter_noise(self, events: list[dict]) -> list[dict]:
        """Remove duplicate clicks within 50ms, modifier-only keys."""
        result: list[dict] = []
        for ev in events:
            if ev["event_type"] == "click":
                if result and result[-1]["event_type"] == "click":
                    prev = result[-1]
                    dt = ev["timestamp"] - prev["timestamp"]
                    if dt < 50:
                        result[-1] = ev  # Keep later one
                        continue
            result.append(ev)
        return result

    def _group_type_events(self, events: list[dict]) -> list[dict]:
        """Merge consecutive 'type' events in same app into one."""
        result: list[dict] = []
        for ev in events:
            if (
                ev["event_type"] == "type"
                and result
                and result[-1]["event_type"] == "type"
                and result[-1]["app_name"] == ev["app_name"]
            ):
                result[-1]["keyboard_value"] = (
                    result[-1].get("keyboard_value") or ""
                ) + (ev.get("keyboard_value") or "")
            else:
                result.append(dict(ev))
        return result

    def _event_to_step(self, ev: dict) -> tuple[dict | None, bool]:
        """Return (step_dict, was_vlm_enriched)."""
        step_id = str(uuid.uuid4())
        app = ev.get("app_name", "unknown")
        ax: dict = ev.get("ax_element") or {}
        enriched = False

        base_step: dict[str, Any] = {
            "id": step_id,
            "on_failure": "pause",
        }

        if ev["event_type"] == "click":
            # VLM enrichment for unlabeled elements
            if not ax.get("label"):
                try:
                    from vlm import enrich_step

                    enrichment = enrich_step(ev)
                    ax["label"] = ax.get("label") or enrichment.get(
                        "suggested_label", ""
                    )
                    ax["role"] = ax.get("role") or enrichment.get(
                        "suggested_role", "AXButton"
                    )
                    desc_suffix = (
                        f" — {enrichment['visual_context']}"
                        if enrichment.get("visual_context")
                        else ""
                    )
                    enriched = enrichment.get("source") == "api"
                except Exception:
                    desc_suffix = ""
            else:
                desc_suffix = ""

            if not ax:
                return (
                    {
                        **base_step,
                        "action": "click",
                        "target": {
                            "app_name": app,
                            "role": "AXUnknown",
                            "label": "",
                            "value": "",
                            "parent_label": "",
                            "confidence_threshold": 0.5,
                            "fallback_ocr": None,
                        },
                        "description": f"Click unknown element in {app}",
                    },
                    enriched,
                )

            label = ax.get("label") or ax.get("value") or ""
            desc = (
                f"Click '{label}' ({ax.get('role', '')}) in {app}{desc_suffix}"
                if label
                else f"Click {ax.get('role', '')} in {app}"
            )
            return (
                {
                    **base_step,
                    "action": "click",
                    "target": {
                        "app_name": app,
                        "role": ax.get("role", "AXButton"),
                        "label": ax.get("label", ""),
                        "value": ax.get("value", ""),
                        "parent_label": ax.get("parent_label", ""),
                        "confidence_threshold": 0.8,
                        "fallback_ocr": label or None,
                    },
                    "description": desc,
                },
                enriched,
            )

        elif ev["event_type"] == "type":
            value = ev.get("keyboard_value") or ""
            return (
                {
                    **base_step,
                    "action": "type",
                    "target": {
                        "app_name": app,
                        "role": "AXTextField",
                        "label": ax.get("label", ""),
                        "value": "",
                        "parent_label": ax.get("parent_label", ""),
                        "confidence_threshold": 0.7,
                    },
                    "value": value,
                    "description": (
                        f"Type '{value[:30]}{'...' if len(value) > 30 else ''}' in {app}"
                    ),
                },
                False,
            )

        elif ev["event_type"] == "key":
            return (
                {
                    **base_step,
                    "action": "key",
                    "target": {
                        "app_name": app,
                        "role": "AXApplication",
                        "label": app,
                        "value": "",
                        "parent_label": "",
                        "confidence_threshold": 1.0,
                    },
                    "value": ev.get("keyboard_value", ""),
                    "description": f"Press {ev.get('keyboard_value', '')} in {app}",
                },
                False,
            )

        return None, False

    def _build_manifest(self, steps: list[dict]) -> dict:
        apps = list({s["target"]["app_name"] for s in steps if s.get("target")})
        actions = list({s["action"] for s in steps})
        return {
            "apps": apps,
            "actions": actions,
            "network": False,
            "file_read": [],
            "file_write": [],
        }
