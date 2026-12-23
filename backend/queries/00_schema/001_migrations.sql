-- Safe to run repeatedly: every object is created only if it is missing.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS Users (
    user_id  SERIAL PRIMARY KEY,
    username VARCHAR(50)  UNIQUE NOT NULL,
    email    VARCHAR(100) UNIQUE NOT NULL,
    password TEXT NOT NULL, -- never plaintext
    timezone TEXT NOT NULL DEFAULT 'UTC'
);

CREATE TABLE IF NOT EXISTS Events (
    event_id    SERIAL PRIMARY KEY,
    user_id     INT NOT NULL
        REFERENCES Users(user_id)
        ON DELETE CASCADE,  
    title       VARCHAR(100) NOT NULL,
    description TEXT,
    start_time  TIMESTAMPTZ NOT NULL,
    end_time    TIMESTAMPTZ NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(), 
    CONSTRAINT events_time_order CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS EventParticipants (
    event_id INT NOT NULL
        REFERENCES Events(event_id)
        ON DELETE CASCADE,
    user_id  INT NOT NULL
        REFERENCES Users(user_id)
        ON DELETE CASCADE,
    status   VARCHAR(20) NOT NULL DEFAULT 'PENDING',  
    PRIMARY KEY (event_id, user_id),
    CONSTRAINT participants_status_valid
        CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED'))
);

CREATE TABLE IF NOT EXISTS UserCalendar (
    calendar_entry_id SERIAL PRIMARY KEY,
    user_id  INT NOT NULL
        REFERENCES Users(user_id)
        ON DELETE CASCADE,
    event_id INT NOT NULL
        REFERENCES Events(event_id)
        ON DELETE CASCADE,
    CONSTRAINT usercalendar_user_event_unique UNIQUE (user_id, event_id)
);

CREATE TABLE IF NOT EXISTS EventEmbeddings (
    embedding_id SERIAL PRIMARY KEY,
    event_id     INT UNIQUE NOT NULL
        REFERENCES Events(event_id)
        ON DELETE CASCADE,
    vector_data  vector(1536) NOT NULL,
    model        TEXT, 
    embedded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower    ON Users (lower(email)); 
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON Users (lower(username));
CREATE INDEX IF NOT EXISTS idx_events_user_start        ON Events (user_id, start_time);
CREATE INDEX IF NOT EXISTS idx_events_start_end         ON Events (start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_participants_user_status ON EventParticipants (user_id, status);
CREATE INDEX IF NOT EXISTS idx_usercalendar_user        ON UserCalendar (user_id);
CREATE INDEX IF NOT EXISTS idx_event_embeddings_hnsw
    ON EventEmbeddings USING hnsw (vector_data vector_cosine_ops);

-- One row per signed-in browser. Only a SHA-256 of the cookie token is kept,
-- so a leaked database copy cannot be used to sign in.
CREATE TABLE IF NOT EXISTS Sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INT NOT NULL
        REFERENCES Users(user_id)
        ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON Sessions (user_id);
