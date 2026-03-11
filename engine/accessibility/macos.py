import subprocess
import sys


def get_frontmost_element() -> dict:
    """
    Uses AppleScript + Accessibility API to get the frontmost element.
    Returns dict with: role, label, value, parent_label, app_name.
    Falls back to empty dict on any error.
    """
    script = """
    tell application "System Events"
        set frontApp to name of first application process whose frontmost is true
        return frontApp
    end tell
    """
    try:
        result = subprocess.run(
            ["osascript", "-e", script], capture_output=True, text=True, timeout=0.5
        )
        app_name = result.stdout.strip() if result.returncode == 0 else "unknown"
        return {
            "app_name": app_name,
            "role": "AXUnknown",
            "label": "",
            "value": "",
            "parent_label": "",
        }
    except Exception:
        return {}


def get_element_at_position(x: float, y: float) -> dict:
    """Get accessibility element at screen coordinates using pyobjc."""
    try:
        import ApplicationServices as AS  # type: ignore[import]
        import AppKit  # type: ignore[import]

        system_element = AS.AXUIElementCreateSystemWide()
        err, element = AS.AXUIElementCopyElementAtPosition(system_element, x, y, None)
        if err == 0 and element:
            role = _get_attr(element, AS.kAXRoleAttribute)
            label = _get_attr(element, AS.kAXTitleAttribute) or _get_attr(
                element, AS.kAXDescriptionAttribute
            )
            value = _get_attr(element, AS.kAXValueAttribute)
            err2, parent = AS.AXUIElementCopyAttributeValue(
                element, AS.kAXParentAttribute, None
            )
            parent_label = (
                _get_attr(parent, AS.kAXTitleAttribute) if err2 == 0 and parent else ""
            )
            return {
                "role": str(role or ""),
                "label": str(label or ""),
                "value": str(value or ""),
                "parent_label": str(parent_label or ""),
            }
    except Exception:
        pass
    return {}


def _get_attr(element: object, attr: str) -> str | None:
    try:
        import ApplicationServices as AS  # type: ignore[import]

        err, val = AS.AXUIElementCopyAttributeValue(element, attr, None)
        return str(val) if err == 0 and val else None
    except Exception:
        return None


def click_element_by_target(target: dict) -> bool:
    """
    Find and click an element matching target dict.
    target has: app_name, role, label, parent_label, index, dry_run
    Returns True on success.
    """
    dry_run = target.get("dry_run", False)
    try:
        return _find_and_click(target, dry_run=dry_run)
    except Exception as e:
        raise RuntimeError(f"click_element_by_target failed: {e}") from e


def _find_and_click(target: dict, dry_run: bool = False) -> bool:
    """BFS the accessibility tree of target app, find element, perform AXPress."""
    try:
        import ApplicationServices as AS  # type: ignore[import]
        import AppKit  # type: ignore[import]
    except ImportError:
        raise RuntimeError(
            "pyobjc not installed. Run: pip install pyobjc-framework-ApplicationServices pyobjc-core AppKit"
        )

    app_name = target.get("app_name", "")
    role = target.get("role", "")
    label = target.get("label", "")

    # Get PID of target app
    running_apps = AppKit.NSWorkspace.sharedWorkspace().runningApplications()
    pid = None
    for app in running_apps:
        if app.localizedName() == app_name:
            pid = app.processIdentifier()
            break
    if not pid:
        raise RuntimeError(f"App not running: {app_name}")

    app_element = AS.AXUIElementCreateApplication(pid)
    # BFS
    queue = [app_element]
    visited = 0
    while queue and visited < 500:
        el = queue.pop(0)
        visited += 1
        el_role = _get_attr(el, AS.kAXRoleAttribute) or ""
        el_label = (
            _get_attr(el, AS.kAXTitleAttribute)
            or _get_attr(el, AS.kAXDescriptionAttribute)
            or ""
        )

        if role in el_role and label.lower() in el_label.lower():
            if dry_run:
                return True
            err = AS.AXUIElementPerformAction(el, AS.kAXPressAction)
            return err == 0

        # Add children to queue
        err, children = AS.AXUIElementCopyAttributeValue(
            el, AS.kAXChildrenAttribute, None
        )
        if err == 0 and children:
            queue.extend(list(children)[:20])

    return False


def type_text(text: str) -> None:
    """Type text using CGEvent Unicode keyboard events."""
    try:
        import Quartz  # type: ignore[import]

        for char in text:
            event_down = Quartz.CGEventCreateKeyboardEvent(None, 0, True)
            event_up = Quartz.CGEventCreateKeyboardEvent(None, 0, False)
            Quartz.CGEventKeyboardSetUnicodeString(event_down, len(char), char)
            Quartz.CGEventKeyboardSetUnicodeString(event_up, len(char), char)
            Quartz.CGEventPost(Quartz.kCGHIDEventTap, event_down)
            Quartz.CGEventPost(Quartz.kCGHIDEventTap, event_up)
    except ImportError:
        # Fallback: use osascript
        import subprocess

        safe = text.replace('"', '\\"')
        subprocess.run(
            [
                "osascript",
                "-e",
                f'tell application "System Events" to keystroke "{safe}"',
            ],
            capture_output=True,
        )
