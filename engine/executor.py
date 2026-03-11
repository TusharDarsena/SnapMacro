import time
import platform
import threading


class MacroExecutor:
    def __init__(self) -> None:
        self._abort_flag = threading.Event()
        self._resume_event = threading.Event()
        self._correction: dict | None = None

    def abort(self) -> None:
        self._abort_flag.set()

    def _resolve_variables(self, macro: dict) -> dict:
        import copy
        resolved = copy.deepcopy(macro)
        variables = macro.get("variables", {})
        if not variables:
            return resolved
        for step in resolved.get("steps", []):
            if step.get("value"):
                for key, val in variables.items():
                    step["value"] = step["value"].replace(f"${key}", str(val))
        return resolved

    def execute(self, macro: dict) -> None:
        macro = self._resolve_variables(macro)
        self._abort_flag.clear()
        steps: list[dict] = macro.get("steps", [])
        total = len(steps)
        started_at = time.time()

        import builtins

        emit = getattr(builtins, "emit", print)

        emit(
            "EXECUTION_PROGRESS",
            {
                "macro_id": macro["id"],
                "status": "running",
                "current_step_index": 0,
                "total_steps": total,
                "log": [],
                "started_at": str(int(started_at * 1000)),
                "finished_at": None,
                "duration_ms": None,
            },
        )

        log_entries: list[dict] = []

        for i, step in enumerate(steps):
            if self._abort_flag.is_set():
                self._emit_complete(macro["id"], "aborted", log_entries, started_at)
                return

            step_start = time.time()
            entry = self._execute_step(step)
            entry["duration_ms"] = int((time.time() - step_start) * 1000)
            log_entries.append(entry)

            emit("EXECUTION_STEP_COMPLETE", entry)
            emit(
                "EXECUTION_PROGRESS",
                {
                    "macro_id": macro["id"],
                    "status": "running",
                    "current_step_index": i + 1,
                    "total_steps": total,
                    "log": log_entries,
                    "started_at": str(int(started_at * 1000)),
                    "finished_at": None,
                    "duration_ms": None,
                },
            )

            if entry["status"] == "failed" and step.get("on_failure") == "abort":
                self._emit_complete(macro["id"], "failed", log_entries, started_at)
                return

            # Respect step wait
            wait_ms = step.get("wait_ms") or 0
            if wait_ms > 0:
                time.sleep(wait_ms / 1000)

        self._emit_complete(macro["id"], "complete", log_entries, started_at)

    def _execute_step(self, step: dict) -> dict:
        action = step.get("action")
        target = step.get("target", {})
        entry: dict = {
            "step_id": step["id"],
            "step_description": step.get("description", ""),
            "status": "failed",
            "duration_ms": 0,
            "strategy_used": "accessibility_api",
            "error": None,
        }

        try:
            from accessibility import click_element_by_target, type_text

            if action == "click":
                success = click_element_by_target(target)
                if not success and platform.system() == "Darwin":
                    entry["strategy_used"] = "applescript_fallback"
                    success = self._try_applescript_fallback(target)
                if not success:
                    entry["strategy_used"] = "ocr"
                    success = self._try_ocr_click(target)
                if not success:
                    entry["status"] = "failed"
                    entry["error"] = (
                        f"Element not found: {target.get('label')} ({target.get('role')})"
                    )
                    if step.get("on_failure") == "pause":
                        try:
                            from PIL import ImageGrab
                            import base64, io
                            img = ImageGrab.grab()
                            buf = io.BytesIO()
                            img.save(buf, format='PNG')
                            screenshot_b64 = base64.standard_b64encode(buf.getvalue()).decode()
                        except Exception:
                            screenshot_b64 = ''
                        import builtins
                        emit_fn = getattr(builtins, "emit", None)
                        if emit_fn:
                            emit_fn('EXECUTION_PAUSED', {
                                'step_id': step['id'],
                                'step_description': step.get('description', ''),
                                'target': step.get('target', {}),
                                'screenshot_b64': screenshot_b64,
                            })
                        self._resume_event.clear()
                        resumed = self._resume_event.wait(timeout=60)
                        if not resumed:
                            entry['error'] = 'User correction timeout (60s)'
                            return entry
                        if self._correction:
                            corrected = {**step, 'target': self._correction}
                            self._correction = None
                            return self._execute_step(corrected)
                    return entry
                entry["status"] = "success"

            elif action == "type":
                type_text(step.get("value") or "")
                entry["status"] = "success"

            elif action == "key":
                self._press_key(step.get("value") or "")
                entry["status"] = "success"

            elif action == "focus_app":
                self._focus_app(target.get("app_name") or "")
                entry["status"] = "success"

            elif action == "wait_element":
                found = self._wait_for_element(target, timeout_ms=5000)
                entry["status"] = "success" if found else "failed"
                if not found:
                    entry["error"] = "Element did not appear within timeout"

            elif action == "open_url":
                import subprocess

                url = step.get("value") or ""
                sys = platform.system()
                if sys == "Darwin":
                    subprocess.run(["open", url], capture_output=True)
                elif sys == "Linux":
                    subprocess.run(["xdg-open", url], capture_output=True)
                elif sys == "Windows":
                    subprocess.run(["start", url], shell=True, capture_output=True)
                entry["status"] = "success"

            else:
                entry["status"] = "skipped"

        except Exception as e:
            entry["status"] = "failed"
            entry["error"] = str(e)

        return entry

    def _try_ocr_click(self, target: dict) -> bool:
        try:
            import pytesseract
            from PIL import ImageGrab
            import subprocess

            ocr_text = target.get("fallback_ocr") or target.get("label") or ""
            if not ocr_text:
                return False

            img = ImageGrab.grab()
            data = pytesseract.image_to_data(
                img, output_type=pytesseract.Output.DICT
            )
            for i, word in enumerate(data["text"]):
                if ocr_text.lower() in (word or "").lower():
                    if int(data["conf"][i]) > 50:
                        x = data["left"][i] + data["width"][i] // 2
                        y = data["top"][i] + data["height"][i] // 2
                        subprocess.run(
                            ["xdotool", "mousemove", str(x), str(y), "click", "1"],
                            capture_output=True,
                        )
                        return True
        except Exception as e:
            print(f"[OCR] fallback error: {e}", flush=True)
        return False

    def _try_applescript_fallback(self, target: dict) -> bool:
        """
        AppleScript fallback — walks the AXTree via osascript.
        Returns True if osascript succeeded (exit code 0).
        """
        import subprocess

        app = target.get("app_name", "")
        label = target.get("label", "")
        role = target.get("role", "AXButton")

        if not app or not label:
            return False

        role_map = {
            "AXButton": "button",
            "AXTextField": "text field",
            "AXTextArea": "text area",
            "AXMenuItem": "menu item",
            "AXCheckBox": "checkbox",
            "AXRadioButton": "radio button",
            "AXComboBox": "combo box",
            "AXLink": "link",
        }
        as_role = role_map.get(role, "button")

        script = f'''
tell application "System Events"
    tell process "{app}"
        set targetEl to first {as_role} whose title is "{label}"
        if targetEl exists then
            click targetEl
            return true
        end if
    end tell
end tell
return false
'''
        try:
            result = subprocess.run(
                ["osascript", "-e", script], capture_output=True, text=True, timeout=3.0
            )
            return result.returncode == 0
        except subprocess.TimeoutExpired:
            return False
        except Exception as e:
            print(f"[AppleScript fallback] Error: {e}", flush=True)
            return False

    def _press_key(self, key_str: str) -> None:
        """Press a key or key combination — macOS via osascript, Linux via xdotool."""
        import subprocess

        if not key_str:
            return

        if platform.system() == "Linux":
            # xdotool key accepts X11 keysym notation (e.g. Return, ctrl+c)
            xdotool_key = key_str.replace("+", "+").replace("cmd", "super")
            subprocess.run(["xdotool", "key", xdotool_key], capture_output=True)
            return

        key_code_map: dict[str, int] = {
            "Return": 36,
            "enter": 36,
            "Tab": 48,
            "tab": 48,
            "Escape": 53,
            "escape": 53,
            "esc": 53,
            "Delete": 51,
            "backspace": 51,
            "ForwardDelete": 117,
            "Up": 126,
            "Down": 125,
            "Left": 123,
            "Right": 124,
            "Home": 115,
            "End": 119,
            "PageUp": 116,
            "PageDown": 121,
            "F1": 122,
            "F2": 120,
            "F3": 99,
            "F4": 118,
            "space": 49,
            "Space": 49,
        }

        if "+" in key_str:
            parts = key_str.lower().split("+")
            modifiers = parts[:-1]
            key = parts[-1]
            modifier_map = {
                "cmd": "command down",
                "command": "command down",
                "ctrl": "control down",
                "control": "control down",
                "alt": "option down",
                "option": "option down",
                "shift": "shift down",
            }
            using_clause = ", ".join(
                modifier_map[m] for m in modifiers if m in modifier_map
            )
            script = f'tell application "System Events" to keystroke "{key}" using {{{using_clause}}}'
            subprocess.run(["osascript", "-e", script], capture_output=True)
            return

        if key_str in key_code_map:
            code = key_code_map[key_str]
            script = f'tell application "System Events" to key code {code}'
            subprocess.run(["osascript", "-e", script], capture_output=True)
            return

        if len(key_str) == 1:
            script = f'tell application "System Events" to keystroke "{key_str}"'
            subprocess.run(["osascript", "-e", script], capture_output=True)
            return

        print(f"[_press_key] Unrecognised key: '{key_str}' — skipping", flush=True)

    def _focus_app(self, app_name: str) -> None:
        import subprocess

        if platform.system() == "Linux":
            subprocess.run(["wmctrl", "-a", app_name], capture_output=True)
        else:
            subprocess.run(
                ["osascript", "-e", f'tell application "{app_name}" to activate'],
                capture_output=True,
            )

    def _wait_for_element(self, target: dict, timeout_ms: int = 5000) -> bool:
        from accessibility import click_element_by_target

        start = time.time()
        while (time.time() - start) * 1000 < timeout_ms:
            try:
                if click_element_by_target({**target, "dry_run": True}):
                    return True
            except Exception:
                pass
            time.sleep(0.2)
        return False

    def _emit_complete(
        self, macro_id: str, status: str, log: list[dict], started_at: float
    ) -> None:
        import builtins

        emit = getattr(builtins, "emit", print)
        finished = time.time()
        emit(
            "EXECUTION_PROGRESS",
            {
                "macro_id": macro_id,
                "status": status,
                "current_step_index": len(log),
                "total_steps": len(log),
                "log": log,
                "started_at": str(int(started_at * 1000)),
                "finished_at": str(int(finished * 1000)),
                "duration_ms": int((finished - started_at) * 1000),
            },
        )
