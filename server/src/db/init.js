import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { getDb } from './connection.js';
import { seedDatabase } from './seed.js';

export function initDatabase({ seed = true } = {}) {
  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const db = getDb();
  const schemaPath = path.join(config.schemaDir, 'sqlite_schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(sql);
  if (seed) {
    seedDatabase(db);
  }
  return db;
}
