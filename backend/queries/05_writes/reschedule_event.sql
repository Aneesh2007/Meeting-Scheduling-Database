-- reschedule_event
-- params: $1 user_id (injected), $2 event_id, $3 new_start, $4 new_end
-- returns: one row: event_id, participants_reset. Run check_conflicts first
-- If the time changed, the events_reset_answers trigger puts the guests' answers back to PENDING
WITH before AS (
  SELECT event_id, start_time, end_time
  FROM Events
  WHERE event_id = $2
    AND user_id  = $1
  FOR UPDATE
),
moved AS (
  UPDATE Events e
  SET start_time = $3,
      end_time   = $4
  FROM before b
  WHERE e.event_id = b.event_id
  RETURNING e.event_id,
            (e.start_time <> b.start_time OR e.end_time <> b.end_time) AS time_changed
)
SELECT m.event_id,
       (SELECT count(*) FROM EventParticipants p
        WHERE p.event_id = m.event_id AND m.time_changed) AS participants_reset
FROM moved m;
