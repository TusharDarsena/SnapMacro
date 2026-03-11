"""Windows Accessibility API stubs.

All functions raise NotImplementedError because Windows support is not
implemented in this build. macOS is required for the demo.
"""

_MSG = (
    "Windows Accessibility API not implemented in this build. Use macOS for the demo."
)


def get_frontmost_element() -> dict:
    raise NotImplementedError(_MSG)


def get_element_at_position(x: float, y: float) -> dict:
    raise NotImplementedError(_MSG)


def click_element_by_target(target: dict) -> bool:
    raise NotImplementedError(_MSG)


def type_text(text: str) -> None:
    raise NotImplementedError(_MSG)
