-- Rules the database enforces itself, whichever program makes the change.
-- Safe to run repeatedly. Needs PostgreSQL 14+ (CREATE OR REPLACE TRIGGER).

-- One row per change to a meeting or its guests. The IDs are deliberately not foreign keys:
-- the record has to outlive the meeting and the people in it.
CREATE TABLE IF NOT EXISTS AuditLog (
    audit_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    actor_id    INT,           -- NULL = changed outside the app, e.g. in psql
    kind        TEXT NOT NULL CHECK (kind IN ('EVENT', 'PARTICIPANT')),
    action      TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
    event_id    INT NOT NULL,
    event_title TEXT NOT NULL, -- as it was at the time
    owner_id    INT NOT NULL,
    subject_id  INT,           -- the guest, for PARTICIPANT rows
    changes     JSONB NOT NULL -- {"column": {"old": ..., "new": ...}}
);
CREATE INDEX IF NOT EXISTS idx_audit_event   ON AuditLog (event_id, audit_id);
CREATE INDEX IF NOT EXISTS idx_audit_owner   ON AuditLog (owner_id, audit_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor   ON AuditLog (actor_id, audit_id);
CREATE INDEX IF NOT EXISTS idx_audit_subject ON AuditLog (subject_id, audit_id);

-- The app calls this before every write. The setting ends with the transaction,
-- so a pooled connection never carries one person's name into another's request.
CREATE OR REPLACE FUNCTION set_actor(actor INT) RETURNS void
LANGUAGE sql AS $$
  SELECT set_config('meetingwise.actor_id', actor::text, true);
$$;

CREATE OR REPLACE FUNCTION current_actor() RETURNS INT
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('meetingwise.actor_id', true), '')::int;
$$;

-- The columns that differ between two rows.
CREATE OR REPLACE FUNCTION row_changes(before JSONB, after JSONB) RETURNS JSONB
LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(jsonb_object_agg(key, jsonb_build_object('old', before -> key, 'new', after -> key)), '{}')
  FROM (SELECT jsonb_object_keys(before || after) AS key) k
  WHERE before -> key IS DISTINCT FROM after -> key;
$$;

CREATE OR REPLACE FUNCTION audit_event() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  ignored CONSTANT TEXT[] := ARRAY['event_id', 'user_id', 'updated_at'];
  before  JSONB := '{}';
  after   JSONB := '{}';
  ev      Events;
  diff    JSONB;
BEGIN
  IF TG_OP = 'DELETE' THEN ev := OLD; ELSE ev := NEW; END IF;
  IF TG_OP <> 'INSERT' THEN before := to_jsonb(OLD) - ignored; END IF;
  IF TG_OP <> 'DELETE' THEN after  := to_jsonb(NEW) - ignored; END IF;
  IF TG_OP = 'DELETE' THEN
    -- The guest rows are about to disappear with the meeting.
    before := before || jsonb_build_object('guest_ids', (
      SELECT COALESCE(jsonb_agg(p.user_id ORDER BY p.user_id), '[]')
      FROM EventParticipants p WHERE p.event_id = ev.event_id));
  END IF;

  diff := row_changes(before, after);
  IF TG_OP <> 'UPDATE' OR diff <> '{}' THEN
    INSERT INTO AuditLog (actor_id, kind, action, event_id, event_title, owner_id, changes)
    VALUES (current_actor(), 'EVENT', TG_OP, ev.event_id, ev.title, ev.user_id, diff);
  END IF;
  RETURN ev;
END;
$$;

CREATE OR REPLACE FUNCTION audit_participant() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  guest EventParticipants;
  ev    Events;
BEGIN
  IF TG_OP = 'DELETE' THEN guest := OLD; ELSE guest := NEW; END IF;
  SELECT * INTO ev FROM Events WHERE event_id = guest.event_id;
  IF NOT FOUND THEN
    RETURN NULL; -- the whole meeting was deleted, and audit_event recorded its guests
  END IF;
  INSERT INTO AuditLog (actor_id, kind, action, event_id, event_title, owner_id, subject_id, changes)
  VALUES (current_actor(), 'PARTICIPANT', TG_OP, ev.event_id, ev.title, ev.user_id, guest.user_id,
          jsonb_build_object('status', jsonb_build_object(
            'old', CASE WHEN TG_OP <> 'INSERT' THEN OLD.status END,
            'new', CASE WHEN TG_OP <> 'DELETE' THEN NEW.status END)));
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER audit_events_write
  AFTER INSERT OR UPDATE ON Events
  FOR EACH ROW EXECUTE FUNCTION audit_event();
-- BEFORE, because the cascade that removes the guests runs first otherwise.
CREATE OR REPLACE TRIGGER audit_events_delete
  BEFORE DELETE ON Events
  FOR EACH ROW EXECUTE FUNCTION audit_event();

CREATE OR REPLACE TRIGGER audit_participants_write
  AFTER INSERT OR DELETE ON EventParticipants
  FOR EACH ROW EXECUTE FUNCTION audit_participant();
CREATE OR REPLACE TRIGGER audit_participants_update
  AFTER UPDATE ON EventParticipants
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION audit_participant();

-- The log is append-only.
CREATE OR REPLACE FUNCTION refuse_audit_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$;
CREATE OR REPLACE TRIGGER audit_append_only
  BEFORE UPDATE OR DELETE ON AuditLog
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_audit_change();

-- Moving a meeting asks its guests to answer again.
-- The name sorts after audit_events_write, so the log shows the move first.
CREATE OR REPLACE FUNCTION reset_answers() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE EventParticipants
  SET status = 'PENDING'
  WHERE event_id = NEW.event_id
    AND status <> 'PENDING';
  RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER events_reset_answers
  AFTER UPDATE ON Events
  FOR EACH ROW
  WHEN ((OLD.start_time, OLD.end_time) IS DISTINCT FROM (NEW.start_time, NEW.end_time))
  EXECUTE FUNCTION reset_answers();

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER events_touch
  BEFORE UPDATE ON Events
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION touch_updated_at();

-- A CHECK constraint can't look at another table, so a trigger keeps owners off their own guest list.
CREATE OR REPLACE FUNCTION refuse_owner_as_guest() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM Events WHERE event_id = NEW.event_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'The owner of a meeting cannot also be a guest';
  END IF;
  RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER participants_not_owner
  AFTER INSERT ON EventParticipants
  FOR EACH ROW EXECUTE FUNCTION refuse_owner_as_guest();
