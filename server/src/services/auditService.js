import { getDb, nowIso } from '../db/connection.js';

export function logAudit(dbOrNull, { actorId = null, action, sourceRef, oldValue = null, newValue = null }) {
  const db = dbOrNull || getDb();
  db.prepare(`
    INSERT INTO audit_entry (actor_id, event_at, action, source_ref, old_value, new_value)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    actorId,
    nowIso(),
    action,
    sourceRef,
    oldValue == null ? null : JSON.stringify(oldValue),
    newValue == null ? null : JSON.stringify(newValue)
  );
}
