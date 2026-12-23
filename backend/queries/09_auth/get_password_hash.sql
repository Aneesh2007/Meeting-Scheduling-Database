-- get_password_hash
-- params: $1 email. INTERNAL: sign-in only, never returned by the API
-- returns: 0..1 row
SELECT user_id, password
FROM Users
WHERE lower(email) = lower($1);
