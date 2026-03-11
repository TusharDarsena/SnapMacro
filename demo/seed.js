const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const os = require('os');

const dbDir = process.env.SNAPMACRO_DB_DIR
  || path.join(os.homedir(), '.config', 'snapmacro');
require('fs').mkdirSync(dbDir, { recursive: true });
const dbPath = path.join(dbDir, 'snapmacro.db');
const db = new Database(dbPath);

// Initialize schema
const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
db.exec(schema);

// Seed demo macro
const macro = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'gmail_demo_macro.json'), 'utf8')
);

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
  JSON.stringify(macro.tags)
);

console.log('Demo macro seeded successfully to:', dbPath);
db.close();
