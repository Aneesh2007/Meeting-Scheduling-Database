-- get_activity
-- params: $1 user_id (injected), $2 only rows before this audit_id (nullable, for paging), $3 limit
-- returns: newest first, across all meetings, deleted ones included. can_open = still on the user's calendar
SELECT a.audit_id, a.changed_at, a.kind, a.action, a.event_id, a.event_title,
       a.actor_id, actor.username AS actor_name,
       a.subject_id, subject.username AS subject_name,
       a.changes,
       EXISTS (SELECT 1 FROM UserEvents ue
               WHERE ue.viewer_id = $1 AND ue.event_id = a.event_id) AS can_open
FROM AuditLog a
LEFT JOIN Users actor   ON actor.user_id   = a.actor_id
LEFT JOIN Users subject ON subject.user_id = a.subject_id
WHERE (a.owner_id = $1 OR a.actor_id = $1 OR a.subject_id = $1)
  AND ($2::bigint IS NULL OR a.audit_id < $2)
ORDER BY a.audit_id DESC
LIMIT $3;
