-- set_password_hash
-- params: $1 user_id, $2 password hash
-- returns: 0 rows = no such user. Signs the user out everywhere, in the same statement
WITH updated AS (
  UPDATE Users
  SET password = $2
  WHERE user_id = $1
  RETURNING user_id
),
signed_out AS (
  DELETE FROM Sessions
  WHERE user_id IN (SELECT user_id FROM updated)
)
SELECT user_id FROM updated;
