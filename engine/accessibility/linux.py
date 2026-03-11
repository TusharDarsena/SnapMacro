"""
engine/accessibility/linux.py

Linux AT-SPI accessibility layer.
Mirrors the same public API as macos.py so the rest of the engine
can import from `accessibility` without any platform checks.
"""

import subprocess
import pyatspi  # type: ignore[import]


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def get_element_at_position(x: float, y: float) -> dict:
    """Return the AT-SPI element under screen coordinates (x, y)."""
    try:
        desktop = pyatspi.Registry.getDesktop(0)
        for app in desktop:
            if not app:
                continue
            for window in app:
                if not window:
                    continue
                el = _find_at_coords(window, int(x), int(y))
                if el:
                    return {
                        "role": el.getRoleName(),
                        "label": el.name or "",
                        "value": _get_value(el),
                        "parent_label": el.parent.name if el.parent else "",
                        "app_name": app.name or "",
                    }
    except Exception as e:
        print(f"[AT-SPI] get_element_at_position error: {e}", flush=True)
    return {}


def click_element_by_target(target: dict) -> bool:
    """
    BFS the AT-SPI tree for an element matching target['role'] + target['label']
    inside target['app_name'], then fire its click/press action.
    """
    try:
        app_name = target.get("app_name", "")
        role = target.get("role", "")
        label = target.get("label", "")

        desktop = pyatspi.Registry.getDesktop(0)
        for app in desktop:
            if not app:
                continue
            if app_name and app_name.lower() not in (app.name or "").lower():
                continue
            result = _bfs_find(app, role, label)
            if result:
                action = result.queryAction()
                for i in range(action.nActions):
                    if action.getName(i).lower() in ("click", "press"):
                        action.doAction(i)
                        return True
    except Exception as e:
        print(f"[AT-SPI] click_element_by_target error: {e}", flush=True)
    return False


def type_text(text: str) -> None:
    """Type text into the currently focused field via xdotool."""
    subprocess.run(
        ["xdotool", "type", "--clearmodifiers", "--", text],
        capture_output=True,
    )


def get_frontmost_element() -> dict:
    """Return the currently focused AT-SPI element."""
    try:
        focused = pyatspi.Registry.getFocusedObject()
        if focused:
            app = focused.getApplication()
            return {
                "role": focused.getRoleName(),
                "label": focused.name or "",
                "value": _get_value(focused),
                "parent_label": focused.parent.name if focused.parent else "",
                "app_name": app.name if app else "",
            }
    except Exception as e:
        print(f"[AT-SPI] get_frontmost_element error: {e}", flush=True)
    return {}


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


def _find_at_coords(element, x: int, y: int):
    """Recursively find the deepest element whose bounding box contains (x, y)."""
    try:
        comp = element.queryComponent()
        bbox = comp.getExtents(pyatspi.DESKTOP_COORDS)
        if not (
            bbox.x <= x <= bbox.x + bbox.width and bbox.y <= y <= bbox.y + bbox.height
        ):
            return None
        # Recurse into children to find the deepest match
        for child in element:
            result = _find_at_coords(child, x, y)
            if result:
                return result
        return element
    except Exception:
        return None


def _bfs_find(root, role: str, label: str, max_depth: int = 20):
    """BFS over the AT-SPI tree to find the first element matching role + label."""
    queue: list[tuple] = [(root, 0)]
    while queue:
        el, depth = queue.pop(0)
        if depth > max_depth:
            continue
        try:
            el_role = el.getRoleName().lower().replace(" ", "")
            el_label = (el.name or "").lower()

            # Strip the "ax" prefix that macOS roles carry so cross-platform
            # macro targets work regardless of where they were recorded.
            role_match = (
                not role or role.lower().replace("ax", "").replace(" ", "") in el_role
            )
            label_match = not label or label.lower() in el_label

            if role_match and label_match and el.name:
                return el

            for child in el:
                if child:
                    queue.append((child, depth + 1))
        except Exception:
            continue
    return None


def _get_value(el) -> str:
    """Return the current value of a value-bearing element, or empty string."""
    try:
        return str(el.queryValue().currentValue)
    except Exception:
        return ""
