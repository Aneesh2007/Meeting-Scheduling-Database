-- get_session_user
-- params: $1 token hash
-- returns: the signed-in user, or 0 rows if the session is unknown or expired
SELECT u.user_id, u.username, u.email, u.timezone
FROM Sessions s
JOIN Users u ON u.user_id = s.user_id
WHERE s.token_hash = $1
  AND s.expires_at > now();
