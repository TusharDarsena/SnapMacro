import time
import threading
import platform
import subprocess
from typing import Callable


class Recorder:
    def __init__(self) -> None:
        self._events: list[dict] = []
        self._recording = False
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._recording:
            self.stop()
        self._events = []
        self._recording = True
        self._thread = threading.Thread(target=self._watch_loop, daemon=True)
        self._thread.start()

    def stop(self) -> list[dict]:
        self._recording = False
        if self._thread:
            self._thread.join(timeout=2.0)
        return self._events

    def _watch_loop(self) -> None:
        """
        Dispatch to the platform-specific recorder implementation.
        Captures mouse clicks (with AX element lookup), keystroke batches,
        and app-focus changes, emitting each as a RECORDED_EVENT.
        """
        system = platform.system()
        if system == "Darwin":
            self._watch_macos()
        elif system == "Windows":
            self._watch_windows()
        elif system == "Linux":
            self._watch_linux()
        else:
            raise RuntimeError(f"Unsupported platform: {system}")

    def _watch_macos(self) -> None:
        """
        Use pynput to capture mouse clicks and keystrokes.
        For each click: look up the AX element at that position.
        For keystrokes: batch consecutive chars into a single 'type' event.
        """
        try:
            from pynput import mouse, keyboard
        except ImportError:
            raise RuntimeError("pynput not installed: pip install pynput")

        from accessibility.macos import get_element_at_position

        try:
            import AppKit  # type: ignore[import]
        except ImportError:
            AppKit = None

        key_buffer: list[str] = []
        key_buffer_lock = threading.Lock()

        def get_frontmost_app() -> str:
            if AppKit:
                try:
                    app = AppKit.NSWorkspace.sharedWorkspace().frontmostApplication()
                    return app.localizedName() if app else "unknown"
                except Exception:
                    pass
            return "unknown"

        def flush_key_buffer() -> None:
            with key_buffer_lock:
                if key_buffer:
                    text = "".join(key_buffer)
                    key_buffer.clear()
                    event = {
                        "timestamp": int(time.time() * 1000),
                        "event_type": "type",
                        "app_name": get_frontmost_app(),
                        "keyboard_value": text,
                    }
                    self._record_event(event)

        def on_click(x: float, y: float, button: object, pressed: bool) -> None:
            if not self._recording:
                return
            if not pressed:
                return
            flush_key_buffer()
            ax_el = get_element_at_position(x, y)
            event = {
                "timestamp": int(time.time() * 1000),
                "event_type": "click",
                "app_name": get_frontmost_app(),
                "mouse_position": {"x": x, "y": y},
                "ax_element": ax_el,
            }
            self._record_event(event)

        def on_key_press(key: object) -> None:
            if not self._recording:
                return
            try:
                char = getattr(key, "char", None)
                if char:
                    with key_buffer_lock:
                        key_buffer.append(char)
                    return
            except AttributeError:
                pass
            flush_key_buffer()
            event = {
                "timestamp": int(time.time() * 1000),
                "event_type": "key",
                "app_name": get_frontmost_app(),
                "keyboard_value": str(key),
            }
            self._record_event(event)

        mouse_listener = mouse.Listener(on_click=on_click)
        key_listener = keyboard.Listener(on_press=on_key_press)
        mouse_listener.start()
        key_listener.start()

        while self._recording:
            time.sleep(0.05)

        flush_key_buffer()
        mouse_listener.stop()
        key_listener.stop()

    def _record_event(self, event: dict) -> None:
        self._events.append(event)
        import builtins

        emit_fn = getattr(builtins, "emit", None)
        if emit_fn:
            emit_fn("RECORDED_EVENT", event)

    def _watch_linux(self) -> None:
        """Linux recorder — uses pynput for input + AT-SPI for element lookup."""
        try:
            from pynput import mouse, keyboard
        except ImportError:
            raise RuntimeError("pynput not installed: pip install pynput")

        from accessibility.linux import get_element_at_position

        key_buffer: list[str] = []
        key_buffer_lock = threading.Lock()

        def get_active_app_name() -> str:
            try:
                result = subprocess.run(
                    ["xdotool", "getactivewindow", "getwindowname"],
                    capture_output=True,
                    text=True,
                )
                return result.stdout.strip()
            except Exception:
                return "unknown"

        def flush_key_buffer() -> None:
            with key_buffer_lock:
                if key_buffer:
                    text = "".join(key_buffer)
                    key_buffer.clear()
                    self._record_event(
                        {
                            "timestamp": int(time.time() * 1000),
                            "event_type": "type",
                            "app_name": get_active_app_name(),
                            "keyboard_value": text,
                        }
                    )

        def on_click(x: float, y: float, button: object, pressed: bool) -> None:
            if not self._recording or not pressed:
                return
            flush_key_buffer()
            ax_el = get_element_at_position(x, y)
            self._record_event(
                {
                    "timestamp": int(time.time() * 1000),
                    "event_type": "click",
                    "app_name": ax_el.get("app_name") or get_active_app_name(),
                    "mouse_position": {"x": x, "y": y},
                    "ax_element": ax_el,
                }
            )

        def on_key_press(key: object) -> None:
            if not self._recording:
                return
            try:
                char = getattr(key, "char", None)
                if char:
                    with key_buffer_lock:
                        key_buffer.append(char)
                    return
            except AttributeError:
                pass
            flush_key_buffer()
            self._record_event(
                {
                    "timestamp": int(time.time() * 1000),
                    "event_type": "key",
                    "app_name": get_active_app_name(),
                    "keyboard_value": str(key).replace("Key.", ""),
                }
            )

        mouse_listener = mouse.Listener(on_click=on_click)
        key_listener = keyboard.Listener(on_press=on_key_press)
        mouse_listener.start()
        key_listener.start()

        while self._recording:
            time.sleep(0.05)

        flush_key_buffer()
        mouse_listener.stop()
        key_listener.stop()

    def _watch_windows(self) -> None:
        raise NotImplementedError("Windows recording not implemented in this build")
