-- get_event_history
-- params: $1 user_id (injected), $2 event_id, $3 limit
-- returns: newest first. The owner sees every change; anyone else only their own and those about them
SELECT a.audit_id, a.changed_at, a.kind, a.action, a.event_id, a.event_title,
       a.actor_id, actor.username AS actor_name,
       a.subject_id, subject.username AS subject_name,
       a.changes
FROM AuditLog a
LEFT JOIN Users actor   ON actor.user_id   = a.actor_id
LEFT JOIN Users subject ON subject.user_id = a.subject_id
WHERE a.event_id = $2
  AND (a.owner_id = $1 OR a.actor_id = $1 OR a.subject_id = $1)
ORDER BY a.audit_id DESC
LIMIT $3;
