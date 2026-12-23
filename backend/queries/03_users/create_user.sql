-- create_user
-- params: $1 username, $2 email, $3 password hash, $4 IANA timezone
-- returns: the new user. The unique indexes on lower(username) and lower(email) reject duplicates
INSERT INTO Users (username, email, password, timezone)
VALUES ($1, $2, $3, $4)
RETURNING user_id, username, email, timezone;
