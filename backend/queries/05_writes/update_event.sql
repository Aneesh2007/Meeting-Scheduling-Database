-- update_event
-- params: $1 user_id (injected), $2 event_id, $3 title, $4 description, $5 start, $6 end (all nullable; NULL = keep current)
-- returns: 0 rows = not found or not owner. Use description = '' to clear it. If the time changed, all RSVPs go back to PENDING. If title/description changed, re-embed (see get_events_missing_embeddings)
WITH before AS (
  SELECT event_id, start_time, end_time
  FROM Events
  WHERE event_id = $2
    AND user_id  = $1
  FOR UPDATE
),
updated AS (
  UPDATE Events e
  SET title       = COALESCE($3, e.title),
      description = COALESCE($4, e.description),
      start_time  = COALESCE($5, e.start_time),
      end_time    = COALESCE($6, e.end_time),
      updated_at  = now()
  FROM before b
  WHERE e.event_id = b.event_id
  RETURNING e.event_id, e.title, e.description, e.start_time, e.end_time,
            (e.start_time <> b.start_time OR e.end_time <> b.end_time) AS time_changed
),
reset AS (
  UPDATE EventParticipants
  SET status = 'PENDING'
  WHERE event_id IN (SELECT event_id FROM updated WHERE time_changed)
  RETURNING 1
)
SELECT u.event_id, u.title, u.description, u.start_time, u.end_time,
       (SELECT count(*) FROM reset) AS participants_reset
FROM updated u;
