import fs from 'node:fs';
import { config } from '../config.js';
import { closeDb } from './connection.js';
import { initDatabase } from './init.js';

closeDb();
for (const suffix of ['', '-wal', '-shm']) {
  const f = config.sqlitePath + suffix;
  if (fs.existsSync(f)) {
    fs.unlinkSync(f);
  }
}
initDatabase({ seed: true });
console.log('Database reset & seeded cleanly at:', config.sqlitePath);
closeDb();
