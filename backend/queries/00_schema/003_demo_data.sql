-- Demo users and meetings, placed around the current week.
-- Safe to run repeatedly: users are kept, and meetings are added only if the demo users own none.
INSERT INTO Users (username, email, password, timezone) VALUES
  ('Maya Rao',     'maya@example.com',   '!', 'Asia/Kolkata'),
  ('Alex Chen',    'alex@example.com',   '!', 'Asia/Kolkata'),
  ('Jordan Smith', 'jordan@example.com', '!', 'Asia/Kolkata'),
  ('Priya Nair',   'priya@example.com',  '!', 'Asia/Kolkata')
ON CONFLICT DO NOTHING;

WITH demo(owner, title, description, day_offset, start_at, minutes) AS (
  VALUES
    ('maya@example.com',   'Sprint planning',       'Agree on the goals for this sprint.',        0, time '10:00', 60),
    ('maya@example.com',   'Design review',         'Walk through the new calendar screens.',     1, time '14:00', 45),
    ('maya@example.com',   'Database query tuning', 'Check indexes used by the availability queries.', 2, time '11:00', 90),
    ('maya@example.com',   'Weekly wrap-up',        'What went well and what is next.',           4, time '16:00', 30),
    ('alex@example.com',   'Budget sync',           'Quarterly spend and forecast.',              1, time '14:15', 45),
    ('alex@example.com',   'Client demo',           'Show the scheduling assistant.',             3, time '15:00', 60),
    ('jordan@example.com', 'Hiring panel',          'Review shortlisted candidates.',             2, time '12:30', 60),
    ('priya@example.com',  'Research readout',      'Findings from the user interviews.',         3, time '10:30', 45)
), added AS (
  INSERT INTO Events (user_id, title, description, start_time, end_time)
  SELECT u.user_id, d.title, d.description, s.starts, s.starts + make_interval(mins => d.minutes)
  FROM demo d
  JOIN Users u ON u.email = d.owner
  CROSS JOIN LATERAL (
    SELECT (date_trunc('week', now() AT TIME ZONE 'Asia/Kolkata')::date + d.day_offset + d.start_at)
           AT TIME ZONE 'Asia/Kolkata' AS starts
  ) s
  WHERE NOT EXISTS (
    SELECT 1 FROM Events e JOIN Users x ON x.user_id = e.user_id
    WHERE x.email IN (SELECT owner FROM demo)
  )
  RETURNING event_id, user_id
)
INSERT INTO EventParticipants (event_id, user_id, status)
SELECT a.event_id, u.user_id,
       CASE WHEN (a.event_id + u.user_id) % 3 = 0 THEN 'PENDING' ELSE 'ACCEPTED' END
FROM added a
JOIN Users u ON u.email IN ('maya@example.com', 'alex@example.com', 'jordan@example.com')
WHERE u.user_id <> a.user_id;
