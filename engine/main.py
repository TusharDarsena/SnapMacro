from dotenv import load_dotenv
import os

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))

import sys
import json
import threading
from recorder import Recorder
from compiler import MacroCompiler
from executor import MacroExecutor

recorder = Recorder()
executor = MacroExecutor()
compiler = MacroCompiler()


def handle_command(cmd: dict) -> dict:
    command = cmd.get("command")
    payload = cmd.get("payload", {})
    req_id = cmd.get("id", "unknown")

    try:
        if command == "PING":
            return {"id": req_id, "status": "ok", "data": {"message": "pong"}}
        elif command == "START_RECORDING":
            recorder.start()
            return {
                "id": req_id,
                "status": "ok",
                "data": {"message": "Recording started"},
            }
        elif command == "STOP_RECORDING":
            events = recorder.stop()
            return {"id": req_id, "status": "ok", "data": {"events": events}}
        elif command == "COMPILE":
            result = compiler.compile(payload["events"])
            return {"id": req_id, "status": "ok", "data": result}
        elif command == "EXECUTE":
            # Run in thread; progress streamed as events
            threading.Thread(
                target=executor.execute, args=(payload["macro"],), daemon=True
            ).start()
            return {
                "id": req_id,
                "status": "ok",
                "data": {"message": "Execution started"},
            }
        elif command == "ABORT_EXECUTION":
            executor.abort()
            return {"id": req_id, "status": "ok", "data": {"message": "Aborted"}}
        elif command == "RESUME_EXECUTION":
            executor._correction = payload.get('corrected_target')
            executor._resume_event.set()
            return {'id': req_id, 'status': 'ok', 'data': {}}
        else:
            return {
                "id": req_id,
                "status": "error",
                "error": f"Unknown command: {command}",
            }
    except Exception as e:
        return {"id": req_id, "status": "error", "error": str(e)}


def emit(event: str, data: dict) -> None:
    """Push an unsolicited event to Electron."""
    print(json.dumps({"event": event, "data": data}), flush=True)


# Make emit available globally for recorder/executor
import builtins

builtins.emit = emit  # type: ignore[attr-defined]

# Announce ready
emit("ENGINE_READY", {})

# Main loop: read commands from stdin
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        cmd = json.loads(line)
        response = handle_command(cmd)
        print(json.dumps(response), flush=True)
    except json.JSONDecodeError as e:
        print(
            json.dumps({"status": "error", "error": f"Invalid JSON: {e}"}), flush=True
        )
