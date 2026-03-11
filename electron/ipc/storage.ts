import { ipcMain } from 'electron';
import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';

function getDb(): Database.Database {
  const dbPath = path.join(app.getPath('userData'), 'snapmacro.db');
  const db = new Database(dbPath);
  const schema = fs.readFileSync(path.join(__dirname, '../../../db/schema.sql'), 'utf8');
  db.exec(schema);
  return db;
}

ipcMain.handle('macro:list', () => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, name, description, updated_at, version,
           json_array_length(json(macro_json), '$.steps') as step_count,
           json_extract(macro_json, '$.execution_stats') as stats_json,
           json_extract(macro_json, '$.tags') as tags_json
    FROM macros ORDER BY updated_at DESC
  `).all() as Array<{
    id: string;
    name: string;
    description: string;
    updated_at: string;
    version: string;
    step_count: number;
    stats_json: string;
    tags_json: string;
  }>;
  db.close();
  return rows.map(r => ({
    ...r,
    execution_stats: JSON.parse(r.stats_json || '{}'),
    tags: JSON.parse(r.tags_json || '[]'),
  }));
});

ipcMain.handle('macro:get', (_event, id: string) => {
  const db = getDb();
  const row = db.prepare('SELECT macro_json FROM macros WHERE id = ?').get(id) as { macro_json: string } | undefined;
  db.close();
  if (!row) throw new Error(`Macro not found: ${id}`);
  return JSON.parse(row.macro_json);
});

ipcMain.handle('macro:save', (_event, macro: Record<string, unknown>) => {
  const db = getDb();
  db.prepare(`
    INSERT OR REPLACE INTO macros (id, name, description, version, created_at, updated_at, macro_json, tags)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    macro.id,
    macro.name,
    macro.description,
    macro.version,
    macro.created_at,
    macro.updated_at,
    JSON.stringify(macro),
    JSON.stringify(macro.tags ?? [])
  );
  db.close();
  return { ok: true };
});

ipcMain.handle('macro:delete', (_event, id: string) => {
  const db = getDb();
  db.prepare('DELETE FROM macros WHERE id = ?').run(id);
  db.close();
  return { ok: true };
});

ipcMain.handle('macro:execution-history', (_event, macroId: string) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT * FROM execution_log WHERE macro_id = ? ORDER BY started_at DESC LIMIT 20
  `).all(macroId) as Array<Record<string, unknown>>;
  db.close();
  return rows.map(r => ({
    ...r,
    log: JSON.parse(r.log_json as string || '[]'),
  }));
});

ipcMain.handle('memory:graph', () => {
  const db = getDb();
  const edges = db.prepare(
    'SELECT * FROM memory_graph ORDER BY weight DESC'
  ).all() as any[];
  const nodeMap = new Map<string, number>();
  for (const e of edges) {
    nodeMap.set(e.from_app, (nodeMap.get(e.from_app) || 0) + e.weight);
    nodeMap.set(e.to_app, (nodeMap.get(e.to_app) || 0) + e.weight);
  }
  const nodes = Array.from(nodeMap.entries()).map(([app_name, total]) => ({
    id: app_name, app_name, total_executions: total,
  }));
  db.close();
  return { nodes, edges };
});
