-- bulk_move_events
-- params: $1 user_id (injected), $2 range_start, $3 range_end, $4 shift interval
-- returns: one row: events_moved, participants_reset. Only moves events the user OWNS whose start is in the range. Single statement = atomic
-- The events_reset_answers trigger puts the guests' answers back to PENDING
WITH moved AS (
  UPDATE Events
  SET start_time = start_time + $4::interval,
      end_time   = end_time   + $4::interval
  WHERE user_id = $1
    AND start_time >= $2
    AND start_time <  $3
    AND $4::interval <> interval '0'
  RETURNING event_id
)
SELECT (SELECT count(*) FROM moved) AS events_moved,
       (SELECT count(*) FROM EventParticipants
        WHERE event_id IN (SELECT event_id FROM moved)) AS participants_reset;
