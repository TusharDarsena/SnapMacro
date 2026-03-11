import { ipcMain, app } from 'electron';
import * as path from 'path';
import Database from 'better-sqlite3';
import { bridge } from '../bridge';
import { v4 as uuidv4 } from 'uuid';

let _lastMacroId: string | null = null;
let _lastMacroSteps: Array<{ id: string; app_name?: string; action?: string }> = [];

ipcMain.handle('macro:execute', async (_event, macro: any) => {
  _lastMacroId = macro?.id ?? null;
  _lastMacroSteps = (macro?.steps ?? []).map((s: any) => ({
    id: s.id,
    app_name: s.target?.app_name ?? '',
    action: s.action ?? '',
  }));
  return bridge.sendCommand('exec-' + uuidv4(), 'EXECUTE', { macro });
});

ipcMain.on('macro:abort', () => {
  bridge.sendCommand('abort-' + uuidv4(), 'ABORT_EXECUTION', {}).catch(console.error);
});

ipcMain.handle('execution:resume', async (_event, payload: {
  macroId: string; stepId: string; correctedTarget: unknown;
}) => {
  const db = new Database(path.join(app.getPath('userData'), 'snapmacro.db'));
  db.prepare(`INSERT INTO corrections
    (id, macro_id, step_id, created_at, original_target, corrected_target)
    VALUES (?,?,?,?,?,?)`)
    .run(uuidv4(), payload.macroId, payload.stepId,
         new Date().toISOString(), '{}',
         JSON.stringify(payload.correctedTarget));
  db.close();
  return bridge.sendCommand('resume-' + uuidv4(), 'RESUME_EXECUTION',
    { corrected_target: payload.correctedTarget });
});

bridge.on('engine-event', (msg: Record<string, unknown>) => {
  if (msg.event !== 'EXECUTION_PROGRESS') return;
  const data = msg.data as any;
  if (!['complete', 'failed', 'aborted'].includes(data.status)) return;

  try {
    const db = new Database(path.join(app.getPath('userData'), 'snapmacro.db'));

    db.prepare(`
      INSERT OR REPLACE INTO execution_log
        (id, macro_id, started_at, finished_at, duration_ms, status, log_json, strategy_breakdown)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(),
      data.macro_id,
      data.started_at,
      data.finished_at,
      data.duration_ms,
      data.status === 'complete' ? 'success' : data.status,
      JSON.stringify(data.log ?? []),
      JSON.stringify(
        (data.log ?? []).reduce((acc: Record<string, number>, e: any) => {
          acc[e.strategy_used] = (acc[e.strategy_used] || 0) + 1;
          return acc;
        }, {})
      )
    );

    const macroRow = db.prepare(
      'SELECT macro_json FROM macros WHERE id = ?'
    ).get(data.macro_id) as { macro_json: string } | undefined;

    if (macroRow) {
      const macro = JSON.parse(macroRow.macro_json);
      const runCount = (macro.execution_stats?.run_count ?? 0) + 1;
      const prevAvg = macro.execution_stats?.avg_duration_ms ?? 0;
      const newAvg = Math.round(
        (prevAvg * (runCount - 1) + (data.duration_ms ?? 0)) / runCount
      );
      const allRuns = db.prepare(
        'SELECT status FROM execution_log WHERE macro_id = ?'
      ).all(data.macro_id) as { status: string }[];
      const successRate = allRuns.length
        ? allRuns.filter(r => r.status === 'success').length / allRuns.length
        : 0;

      macro.execution_stats = {
        run_count: runCount,
        avg_duration_ms: newAvg,
        success_rate: successRate,
        last_run: data.finished_at,
      };
      db.prepare('UPDATE macros SET macro_json = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(macro), new Date().toISOString(), data.macro_id);
    }

    // Write memory graph edges for consecutive successful steps
    if (data.status === 'complete' && _lastMacroId === data.macro_id) {
      const log: Array<{ step_id: string; status: string }> = data.log ?? [];
      const successfulStepIds = log
        .filter(e => e.status === 'success')
        .map(e => e.step_id);

      for (let i = 0; i < successfulStepIds.length - 1; i++) {
        const fromStep = _lastMacroSteps.find(s => s.id === successfulStepIds[i]);
        const toStep = _lastMacroSteps.find(s => s.id === successfulStepIds[i + 1]);
        if (!fromStep || !toStep) continue;

        const from_app = fromStep.app_name || 'unknown';
        const to_app = toStep.app_name || 'unknown';
        const action = fromStep.action || 'unknown';
        const ts = new Date().toISOString();

        const existing = db.prepare(
          'SELECT id, weight FROM memory_graph WHERE from_app = ? AND action = ? AND to_app = ? AND macro_id = ?'
        ).get(from_app, action, to_app, data.macro_id) as { id: string; weight: number } | undefined;

        if (existing) {
          db.prepare('UPDATE memory_graph SET weight = ? WHERE id = ?')
            .run(existing.weight + 1, existing.id);
        } else {
          db.prepare(`INSERT INTO memory_graph (id, from_app, action, to_app, macro_id, timestamp, weight)
            VALUES (?, ?, ?, ?, ?, ?, 1)`)
            .run(uuidv4(), from_app, action, to_app, data.macro_id, ts);
        }
      }
    }

    db.close();
  } catch (err) {
    console.error('[executor] engine-event handler error:', err);
  }
});
