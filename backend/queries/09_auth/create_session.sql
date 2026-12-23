-- create_session
-- params: $1 token hash, $2 user_id, $3 lifetime interval
-- returns: one row. Also clears this user's expired sessions
WITH expired AS (
  DELETE FROM Sessions
  WHERE user_id = $2
    AND expires_at <= now()
)
INSERT INTO Sessions (token_hash, user_id, expires_at)
VALUES ($1, $2, now() + $3::interval)
RETURNING user_id, expires_at;
