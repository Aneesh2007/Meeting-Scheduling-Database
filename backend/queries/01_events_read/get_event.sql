-- get_event
-- params: $1 user_id (injected), $2 event_id
-- returns: 0..1 row
SELECT ue.event_id, ue.owner_id, o.username AS owner_username,
       ue.title, ue.description, ue.start_time, ue.end_time, ue.role, ue.status,
       (SELECT count(*) FROM EventParticipants p WHERE p.event_id = ue.event_id) AS participant_count,
       EXISTS (SELECT 1 FROM UserCalendar uc
               WHERE uc.user_id = $1 AND uc.event_id = ue.event_id) AS starred
FROM UserEvents ue
JOIN Users o ON o.user_id = ue.owner_id
WHERE ue.viewer_id = $1 AND ue.event_id = $2;
