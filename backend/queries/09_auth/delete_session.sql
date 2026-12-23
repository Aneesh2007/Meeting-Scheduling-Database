-- delete_session
-- params: $1 token hash
-- returns: 0 rows = already signed out
DELETE FROM Sessions
WHERE token_hash = $1
RETURNING user_id;
