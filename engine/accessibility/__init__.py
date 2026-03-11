# engine/accessibility/__init__.py
import platform

system = platform.system()

if system == "Darwin":
    from .macos import (  # type: ignore[import]
        get_element_at_position,
        click_element_by_target,
        type_text,
        get_frontmost_element,
    )
elif system == "Windows":
    from .windows import (  # type: ignore[import]
        get_element_at_position,
        click_element_by_target,
        type_text,
        get_frontmost_element,
    )
elif system == "Linux":
    from .linux import (  # type: ignore[import]
        get_element_at_position,
        click_element_by_target,
        type_text,
        get_frontmost_element,
    )
else:
    raise RuntimeError(f"Unsupported platform: {system}")
