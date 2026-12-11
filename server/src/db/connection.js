import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

let dbInstance = null;

export function getDb() {
  if (!dbInstance) {
    const dbPath = process.env.TEST_DB_PATH || config.sqlitePath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    dbInstance = new DatabaseSync(dbPath);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA busy_timeout = 5000;');
  }
  return dbInstance;
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

/**
 * Atomic transaction helper using BEGIN IMMEDIATE to prevent concurrent overselling (S2).
 */
export function withTransaction(fn) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors if already rolled back
    }
    throw err;
  }
}

export function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function addHoursIso(hours, from = new Date()) {
  return new Date(from.getTime() + hours * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function addDaysIso(days, from = new Date()) {
  return new Date(from.getTime() + days * 86400 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
