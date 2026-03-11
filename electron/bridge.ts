import { EventEmitter } from 'events';
import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

class PythonBridge extends EventEmitter {
  private process: ChildProcess | null = null;
  private pending: Map<string, PendingRequest> = new Map();
  private lineBuffer = '';

  start(): void {
    const enginePath = path.join(__dirname, '../../engine/main.py');
    const engineDir = path.join(__dirname, '../../engine');
    const homedir = require('os').homedir();
    const python = (() => {
      if (process.platform === 'win32') return 'python';
      // Check venv candidates in order of preference
      const candidates = [
        path.join(homedir, '.snapmacro-venv', 'bin', 'python3'),
        path.join(engineDir, '.venv', 'bin', 'python3'),
      ];
      for (const p of candidates) {
        try { require('fs').accessSync(p); return p; } catch { /* try next */ }
      }
      return 'python3';
    })();

    this.process = spawn(python, [enginePath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.process.stdout?.on('data', (data: Buffer) => {
      this.lineBuffer += data.toString();
      const lines = this.lineBuffer.split('\n');
      this.lineBuffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed) as Record<string, unknown>;
          this._handleMessage(msg);
        } catch {
          // ignore non-JSON lines
        }
      }
    });

    this.process.stderr?.on('data', (data: Buffer) => {
      console.error('[Python engine stderr]', data.toString());
    });

    this.process.on('exit', (code) => {
      if (code !== 0) {
        console.error(`[Python engine] exited with code ${code}`);
        this.emit('engine-error', { code });
      }
    });
  }

  private _handleMessage(msg: Record<string, unknown>): void {
    if (msg.event) {
      // Unsolicited streaming event
      this.emit('engine-event', msg);
      return;
    }
    if (msg.id) {
      const id = msg.id as string;
      const pending = this.pending.get(id);
      if (pending) {
        this.pending.delete(id);
        if (msg.status === 'ok') {
          pending.resolve(msg.data);
        } else {
          pending.reject(new Error(msg.error as string));
        }
      }
    }
  }

  sendCommand(id: string, command: string, payload: Record<string, unknown>): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.process?.stdin) {
        reject(new Error('Engine not started'));
        return;
      }
      this.pending.set(id, { resolve, reject });
      const msg = JSON.stringify({ id, command, payload }) + '\n';
      this.process.stdin.write(msg);
    });
  }

  stop(): void {
    this.process?.kill();
  }
}

export const bridge = new PythonBridge();
