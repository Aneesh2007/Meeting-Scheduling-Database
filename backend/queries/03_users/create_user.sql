-- create_user
-- params: $1 username, $2 email, $3 IANA timezone
-- returns: the new user. There is no login yet, so '!' marks the password as unusable rather than storing a fake one
INSERT INTO Users (username, email, password, timezone)
VALUES ($1, $2, '!', $3)
RETURNING user_id, username, email, timezone;
